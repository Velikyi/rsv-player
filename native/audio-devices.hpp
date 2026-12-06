#include <CoreAudio/CoreAudio.h>

static int listAudioDevices(){
 AudioObjectPropertyAddress address{kAudioHardwarePropertyDevices,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};UInt32 bytes=0;
 if(AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,&address,0,nullptr,&bytes)!=noErr)throw std::runtime_error("Cannot enumerate local audio devices");
 std::vector<AudioDeviceID> devices(bytes/sizeof(AudioDeviceID));AudioObjectGetPropertyData(kAudioObjectSystemObject,&address,0,nullptr,&bytes,devices.data());
 std::cout<<"{\"devices\":[";bool first=true;
 for(auto device:devices){AudioObjectPropertyAddress streams{kAudioDevicePropertyStreamConfiguration,kAudioDevicePropertyScopeOutput,kAudioObjectPropertyElementMain};UInt32 size=0;if(AudioObjectGetPropertyDataSize(device,&streams,0,nullptr,&size)!=noErr)continue;
  std::vector<uint8_t> storage(size);auto buffers=reinterpret_cast<AudioBufferList*>(storage.data());if(AudioObjectGetPropertyData(device,&streams,0,nullptr,&size,buffers)!=noErr)continue;UInt32 channels=0;for(UInt32 i=0;i<buffers->mNumberBuffers;i++)channels+=buffers->mBuffers[i].mNumberChannels;if(!channels)continue;
  CFStringRef uid=nullptr,name=nullptr;AudioObjectPropertyAddress prop{kAudioDevicePropertyDeviceUID,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};size=sizeof(uid);if(AudioObjectGetPropertyData(device,&prop,0,nullptr,&size,&uid)!=noErr)continue;prop.mSelector=kAudioObjectPropertyName;size=sizeof(name);AudioObjectGetPropertyData(device,&prop,0,nullptr,&size,&name);
  if(!first)std::cout<<",";first=false;std::cout<<"{\"id\":"<<quote(text(uid))<<",\"name\":"<<quote(text(name))<<",\"channels\":"<<channels<<"}";
 }std::cout<<"]}"<<std::endl;return 0;
}
