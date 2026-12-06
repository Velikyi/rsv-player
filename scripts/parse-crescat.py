"""Turn the reviewed Crescat table extraction into an auditable cue plan."""
import json,re
raw=json.load(open('tmp/pdfs/crescat-tables.json'))
rows=[(i+1,r) for i,tables in enumerate(raw) for table in tables for r in table if len(r)==5 and (r[0] or '').isdigit()]
speaking={7,10,13,16,19,22,25,28,32,33};songs={5,6,8,9,11,12,14,15,17,18,20,21,23,24,26,27,29,31,34}
plan=[]
for page,(number,start,duration,title,content) in rows:
 n=int(number);blocks=[];notes=[];current=None
 for line in (content or '').splitlines():
  match=re.match(r'^(SUPER|STK):\s*(.*)$',line,re.I)
  if match:
   current={'type':match[1].lower(),'lines':[]};blocks.append(current)
   if match[2]:current['lines'].append(match[2])
  elif re.match(r'^SUPER\b',line,re.I):
   current={'type':'super','lines':[line],'incomplete':True};blocks.append(current)
  elif current:current['lines'].append(line)
  else:notes.append(line)
 if n==34:blocks=[{'type':'lyrics','name':title}];notes=[]
 colour='#F4D600' if n in speaking else '#779BE7' if n in songs else '#77C785' if n==30 else '#FFAB33' if n!=3 else '#9d9d9d'
 plan.append({'number':n,'label':number.zfill(2)+' - '+title,'colour':colour,'notes':'\n'.join(notes),'source':{'page':page,'start':start,'duration':duration,'vbCg':content},'blocks':blocks})
assert len(plan)==35
assert [p['number'] for p in plan]==list(range(1,36))
for p in plan:
 for b in p['blocks']:
  if b['type']=='super':assert 1<=len(b['lines'])<=2,(p,b)
json.dump(plan,open('artifacts/crescat/import-plan.json','w'),ensure_ascii=False,indent=2)
print({k:sum(b['type']==k for p in plan for b in p['blocks']) for k in ['super','stk','lyrics']})
