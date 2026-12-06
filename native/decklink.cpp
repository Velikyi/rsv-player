// Uses the versioned DeckLink interfaces in the SDK shipped with the NDI SDK.
// A separate process isolates hardware scheduling from the controller/renderer.
#include "DeckLinkAPI.h"
#include <atomic>
#include <algorithm>
#include <chrono>
#include <cstring>
#include <unordered_map>
#include <iostream>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>
#include <unistd.h>
#include <thread>
#include <poll.h>
#include <fcntl.h>
#include <Accelerate/Accelerate.h>
#include <pthread/qos.h>

static std::string text(CFStringRef s) {
  if (!s) return "";
  std::vector<char> b(CFStringGetMaximumSizeForEncoding(CFStringGetLength(s), kCFStringEncodingUTF8)+1);
  CFStringGetCString(s,b.data(),b.size(),kCFStringEncodingUTF8); CFRelease(s); return b.data();
}
static std::string quote(const std::string& s) {
  std::string r="\""; for(unsigned char c:s) { if(c=='"'||c=='\\')r+='\\'; if(c>=32)r+=c; } return r+'"';
}
static void check(HRESULT hr,const char* message) { if(hr!=S_OK)throw std::runtime_error(message); }
static std::string deviceID(IDeckLink* device, int index) {
  IDeckLinkAttributes* attributes=nullptr; int64_t id=0;
  if(device->QueryInterface(IID_IDeckLinkAttributes,(void**)&attributes)==S_OK) {
    HRESULT hr=attributes->GetInt(BMDDeckLinkPersistentID,&id); attributes->Release();
    if(hr==S_OK)return std::to_string(id);
  }
  return "index:"+std::to_string(index);
}
#include "audio-devices.hpp"

static bool externalKey(IDeckLink* device) {
  IDeckLinkAttributes* attributes=nullptr; bool supported=false;
  if(device->QueryInterface(IID_IDeckLinkAttributes,(void**)&attributes)==S_OK) {
    attributes->GetFlag(BMDDeckLinkSupportsExternalKeying,&supported);attributes->Release();
  } return supported;
}
static int listDevices() {
  auto iterator=CreateDeckLinkIteratorInstance();
  if(!iterator)throw std::runtime_error("Desktop Video driver unavailable");
  std::cout<<"{\"driverAvailable\":true,\"devices\":[";
  IDeckLink* device=nullptr;int index=0;bool first=true;
  while(iterator->Next(&device)==S_OK) {
    CFStringRef name=nullptr;device->GetDisplayName(&name);IDeckLinkOutput* output=nullptr;
    if(device->QueryInterface(IID_IDeckLinkOutput,(void**)&output)==S_OK) {
      if(!first)std::cout<<",";first=false;
      std::cout<<"{\"id\":"<<quote(deviceID(device,index))<<",\"name\":"<<quote(text(name))<<",\"externalKeying\":"<<(externalKey(device)?"true":"false")<<",\"modes\":[";
      IDeckLinkDisplayModeIterator* modes=nullptr;bool firstMode=true;
      if(output->GetDisplayModeIterator(&modes)==S_OK) {
        IDeckLinkDisplayMode* mode=nullptr;
        while(modes->Next(&mode)==S_OK) {
          BMDDisplayModeSupport support=bmdDisplayModeNotSupported;
          output->DoesSupportVideoMode(mode->GetDisplayMode(),bmdFormat8BitBGRA,bmdVideoOutputFlagDefault,&support,nullptr);
          if(support==bmdDisplayModeNotSupported)output->DoesSupportVideoMode(mode->GetDisplayMode(),bmdFormat8BitYUV,bmdVideoOutputFlagDefault,&support,nullptr);
          if(support!=bmdDisplayModeNotSupported) {
            CFStringRef label=nullptr;mode->GetName(&label);BMDTimeValue duration;BMDTimeScale scale;mode->GetFrameRate(&duration,&scale);
            if(!firstMode)std::cout<<",";firstMode=false;
            std::cout<<"{\"name\":"<<quote(text(label))<<",\"width\":"<<mode->GetWidth()<<",\"height\":"<<mode->GetHeight()<<",\"fps\":"<<double(scale)/duration<<"}";
          }mode->Release();
        }modes->Release();
      }std::cout<<"]}";output->Release();
    } else if(name)CFRelease(name);
    device->Release();index++;
  }iterator->Release();std::cout<<"]}"<<std::endl;return 0;
}

class Engine final : public IDeckLinkVideoOutputCallback {
  std::atomic<ULONG> refs{1};
  std::mutex mutex;
  std::vector<uint8_t> latest;
  std::vector<IDeckLinkMutableVideoFrame*> pool;
  IDeckLinkOutput* output=nullptr;
  IDeckLinkKeyer* keyer=nullptr;
  IDeckLinkVideoConversion* converter=nullptr;
  IDeckLinkMutableVideoFrame* sourceFrame=nullptr;
  IDeckLinkMutableVideoFrame* convertedFrame=nullptr;
  std::vector<uint8_t> prepared;
  uint64_t received=0, displayedVersion=0, repeated=0;
  BMDTimeValue duration=0, sequence=0;
  BMDTimeScale scale=0;
  std::atomic<bool> running{false};
  uint64_t completed=0, late=0, dropped=0;
  std::unordered_map<IDeckLinkVideoFrame*,uint64_t> filledVersion;
  uint64_t lastLogMs=0;
  bool straight=true,audioEnabled=false;
  BMDTimeValue audioSequence=0;
  std::atomic<uint64_t> audioFrames{0};
public:
  int width=0,height=0;
  HRESULT QueryInterface(REFIID iid,LPVOID* value) override {
    if(!value)return E_INVALIDARG;
    const auto unknown=CFUUIDGetUUIDBytes(IUnknownUUID);
    if(std::memcmp(&iid,&IID_IDeckLinkVideoOutputCallback,sizeof(iid))==0 || std::memcmp(&iid,&unknown,sizeof(iid))==0) {
      *value=static_cast<IDeckLinkVideoOutputCallback*>(this);AddRef();return S_OK;
    }*value=nullptr;return E_NOINTERFACE;
  }
  ULONG AddRef() override { return ++refs; }
  ULONG Release() override { auto r=--refs;if(!r)delete this;return r; }
  HRESULT ScheduledPlaybackHasStopped() override { return S_OK; }
  HRESULT ScheduledFrameCompleted(IDeckLinkVideoFrame* frame,BMDOutputFrameCompletionResult result) override {
    static std::once_flag qosFlag;
    std::call_once(qosFlag,[](){pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE,0);});
    void* bytes=nullptr;
    if(frame->GetBytes(&bytes)!=S_OK)return E_FAIL;
    std::lock_guard<std::mutex> lock(mutex);
    if(!running)return S_OK;
    completed++;if(result==bmdOutputFrameDisplayedLate)late++;if(result==bmdOutputFrameDropped)dropped++;
    // Refill a pooled frame only when a newer picture exists: a static cue repeats
    // without copying 8 MB per output frame.
    auto filled=filledVersion.find(frame);
    if(filled==filledVersion.end()||filled->second!=received){
      std::memcpy(bytes,latest.data(),latest.size());filledVersion[frame]=received;
    }
    if(displayedVersion==received)repeated++;else displayedVersion=received;
    HRESULT hr=output->ScheduleVideoFrame(frame,sequence++*duration,duration,scale);
    if(hr!=S_OK){running=false;std::cout<<"{\"status\":\"error\",\"error\":\"Frame scheduling failed\"}"<<std::endl;}
    return hr;
  }
  void logMetrics(){
    if(!running)return;
    const auto now=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();
    if(now-lastLogMs<1000)return;
    lastLogMs=now;
    uint64_t c,l,d,r,rep;bool ae;
    {std::lock_guard<std::mutex> lock(mutex);c=completed;l=late;d=dropped;r=received;rep=repeated;ae=audioEnabled;}
    std::cout<<"{\"status\":\"running\",\"completed\":"<<c<<",\"late\":"<<l<<",\"dropped\":"<<d<<",\"received\":"<<r<<",\"repeated\":"<<rep<<",\"audioFrames\":"<<audioFrames.load()<<",\"audioEnabled\":"<<(ae?"true":"false")<<"}"<<std::endl;
  }
  void start(IDeckLink* device, BMDDisplayMode mode, bool unpremultiply, bool keyFill, bool withAudio) {
    straight=keyFill&&unpremultiply;
    if(keyFill&&!externalKey(device))throw std::runtime_error("Selected device does not support external key/fill");
    check(device->QueryInterface(IID_IDeckLinkOutput,(void**)&output),"Output interface unavailable");
    const BMDPixelFormat pixelFormat=keyFill?bmdFormat8BitBGRA:bmdFormat8BitYUV;
    BMDDisplayModeSupport support=bmdDisplayModeNotSupported;IDeckLinkDisplayMode* display=nullptr;
    check(output->DoesSupportVideoMode(mode,pixelFormat,bmdVideoOutputFlagDefault,&support,&display),"Mode query failed");
    // Older driver compatibility interfaces may reject RGB in the capability query
    // even though scheduled RGB output is accepted. Validate against the mode list,
    // then let EnableVideoOutput / ScheduleVideoFrame report actual support.
    if(support==bmdDisplayModeNotSupported||!display){
      if(display){display->Release();display=nullptr;}
      IDeckLinkDisplayModeIterator* modes=nullptr;
      check(output->GetDisplayModeIterator(&modes),"Cannot enumerate output modes");
      IDeckLinkDisplayMode* candidate=nullptr;
      while(modes->Next(&candidate)==S_OK){if(candidate->GetDisplayMode()==mode){display=candidate;break;}candidate->Release();}
      modes->Release();if(!display)throw std::runtime_error("Device does not expose selected video mode");
    }
    width=display->GetWidth();height=display->GetHeight();display->GetFrameRate(&duration,&scale);display->Release();
    latest.resize(size_t(width)*height*(keyFill?4:2),0);
    if(!keyFill){
      converter=CreateVideoConversionInstance();if(!converter)throw std::runtime_error("Video conversion unavailable");
      check(output->CreateVideoFrame(width,height,width*4,bmdFormat8BitBGRA,bmdFrameFlagDefault,&sourceFrame),"BGRA source allocation failed");
      void* source=nullptr;check(sourceFrame->GetBytes(&source),"Source bytes unavailable");std::memset(source,0,size_t(width)*height*4);
      check(output->CreateVideoFrame(width,height,width*2,bmdFormat8BitYUV,bmdFrameFlagDefault,&convertedFrame),"YUV staging allocation failed");
      check(converter->ConvertFrame(sourceFrame,convertedFrame),"Initial YUV conversion failed");
      void* black=nullptr;check(convertedFrame->GetBytes(&black),"YUV staging bytes unavailable");std::memcpy(latest.data(),black,latest.size());
      prepared.resize(latest.size());
      // Disable any keyer left enabled by another application or a prior session.
      if(device->QueryInterface(IID_IDeckLinkKeyer,(void**)&keyer)==S_OK)check(keyer->Disable(),"Cannot disable keyer");
    }
    if(keyFill)check(device->QueryInterface(IID_IDeckLinkKeyer,(void**)&keyer),"Keyer interface unavailable");
    check(output->EnableVideoOutput(mode,bmdVideoOutputFlagDefault),"Cannot enable output (device busy or mode unavailable)");
    if(keyFill){check(keyer->Enable(true),"External keying could not be enabled");check(keyer->SetLevel(255),"Key level failed");}
    check(output->SetScheduledFrameCompletionCallback(this),"Completion callback failed");
    for(int i=0;i<3;i++) {
      IDeckLinkMutableVideoFrame* frame=nullptr;
      check(output->CreateVideoFrame(width,height,width*(keyFill?4:2),pixelFormat,bmdFrameFlagDefault,&frame),"Frame allocation failed");
      pool.push_back(frame);void* bytes=nullptr;check(frame->GetBytes(&bytes),"Frame bytes unavailable");if(converter)check(converter->ConvertFrame(sourceFrame,frame),"Preroll conversion failed");else std::memset(bytes,0,latest.size());
      check(output->ScheduleVideoFrame(frame,sequence++*duration,duration,scale),"Preroll failed");
    }
    audioEnabled=withAudio&&output->EnableAudioOutput(bmdAudioSampleRate48kHz,bmdAudioSampleType16bitInteger,2,bmdAudioOutputStreamTimestamped)==S_OK;
    running=true;check(output->StartScheduledPlayback(0,scale,1.0),"Scheduled playback failed");
    std::cout<<"{\"status\":\"running\",\"width\":"<<width<<",\"height\":"<<height<<",\"externalKeying\":"<<(keyFill?"true":"false")<<"}"<<std::endl;
  }
  bool isRunning(){return running;}
  void finishInput(){running=false;}
  void receiveAudio(void* bytes,uint32_t count){
    if(!audioEnabled||!running)return;uint32_t buffered=0;output->GetBufferedAudioSampleFrameCount(&buffered);if(buffered>9600)return;
    BMDTimeValue now=0;double speed=1;if(output->GetScheduledStreamTime(48000,&now,&speed)!=S_OK)return;
    if(audioSequence<now||audioSequence>now+9600)audioSequence=now+2880;
    uint32_t written=0;if(output->ScheduleAudioSamples(bytes,count,audioSequence,48000,&written)==S_OK){audioSequence+=written;audioFrames+=written;}
  }
  void receive(std::vector<uint8_t>& frame) {
    if(straight){
      // vImage keeps this off the scalar path: ~8x faster than the per-pixel divide.
      vImage_Buffer buffer{frame.data(),(vImagePixelCount)height,(vImagePixelCount)width,(size_t)width*4};
      if(vImageUnpremultiplyData_BGRA8888(&buffer,&buffer,kvImageNoFlags)!=kvImageNoError)
        throw std::runtime_error("Unpremultiply failed");
    }
    if(converter){
      void* source=nullptr;check(sourceFrame->GetBytes(&source),"Source bytes unavailable");
      std::memcpy(source,frame.data(),frame.size());
      check(converter->ConvertFrame(sourceFrame,convertedFrame),"BGRA to YUV conversion failed");
      void* converted=nullptr;check(convertedFrame->GetBytes(&converted),"Converted bytes unavailable");
      std::memcpy(prepared.data(),converted,prepared.size());
      std::lock_guard<std::mutex> lock(mutex);latest.swap(prepared);received++;
    }else{std::lock_guard<std::mutex> lock(mutex);latest.swap(frame);received++;}
    logMetrics();
  }
  void stop() {
    running=false;
    if(output){output->StopScheduledPlayback(0,nullptr,scale);output->SetScheduledFrameCompletionCallback(nullptr);}
    {std::lock_guard<std::mutex> lock(mutex);filledVersion.clear();}
    if(keyer){keyer->Disable();keyer->Release();keyer=nullptr;}
    if(convertedFrame){convertedFrame->Release();convertedFrame=nullptr;}
    if(sourceFrame){sourceFrame->Release();sourceFrame=nullptr;}
    if(converter){converter->Release();converter=nullptr;}
    if(output){if(audioEnabled)output->DisableAudioOutput();output->DisableVideoOutput();output->Release();output=nullptr;}
    for(auto frame:pool)frame->Release();pool.clear();
  }
  ~Engine(){stop();}
};
int main(int argc,char** argv) {
  try {
    if(argc==2&&std::string(argv[1])=="--list")return listDevices();
    if(argc==2&&std::string(argv[1])=="--audio-devices")return listAudioDevices();
    if(argc<4)throw std::runtime_error("Usage: --list OR --output DEVICE_ID MODE [premultiplied]");
    std::string modeName=argv[3];BMDDisplayMode mode;
    if(modeName=="1080p50")mode=bmdModeHD1080p50;
    else if(modeName=="1080p25")mode=bmdModeHD1080p25;
    else if(modeName=="1080p5994")mode=bmdModeHD1080p5994;
    else if(modeName=="720p50")mode=bmdModeHD720p50;
    else throw std::runtime_error("Unsupported mode");
    auto iterator=CreateDeckLinkIteratorInstance();if(!iterator)throw std::runtime_error("Desktop Video driver unavailable");
    IDeckLink* device=nullptr;int index=0;
    while(iterator->Next(&device)==S_OK) {if(deviceID(device,index)==argv[2])break;device->Release();device=nullptr;index++;}
    iterator->Release();if(!device)throw std::runtime_error("Configured device is not connected");
    auto engine=new Engine();
    try{engine->start(device,mode,argc<5||std::string(argv[4])!="premultiplied",argc<6||std::string(argv[5])!="fill-only",argc>6&&std::string(argv[6])=="--audio");}catch(...){device->Release();engine->stop();engine->Release();throw;}device->Release();
    std::thread audioThread;
    if(argc>6&&std::string(argv[6])=="--audio"&&fcntl(3,F_GETFD)!=-1)audioThread=std::thread([engine](){
      pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE,0);
      std::vector<uint8_t> pcm(4096);size_t received=0;
      while(engine->isRunning()){pollfd pfd{3,POLLIN,0};if(poll(&pfd,1,100)<=0)continue;if(pfd.revents&(POLLERR|POLLHUP|POLLNVAL))break;
        auto n=read(3,pcm.data()+received,pcm.size()-received);if(n<=0)break;received+=n;if(received==pcm.size()){engine->receiveAudio(pcm.data(),1024);received=0;}
      }
    });
    std::vector<uint8_t> frame(size_t(engine->width)*engine->height*4);
    while(true) {
      size_t received=0;while(received<frame.size()){auto n=read(STDIN_FILENO,frame.data()+received,frame.size()-received);if(n<=0)break;received+=n;}
      if(received!=frame.size())break;engine->receive(frame);
    }
    engine->finishInput();if(audioThread.joinable())audioThread.join();engine->stop();engine->Release();return 0;
  }catch(const std::exception& e){std::cout<<"{\"status\":\"error\",\"error\":"<<quote(e.what())<<"}"<<std::endl;return 1;}
}
