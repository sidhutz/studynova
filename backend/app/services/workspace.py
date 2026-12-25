import re
from datetime import datetime,timezone,timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from app.database.store import require
from .study import analytics, schedule, SUBJECTS

GROUPS = dict(notes='notes',tasks='tasks',flashcards='cards',mindMapNodes='nodes',conversations='conversations')
DEFAULT = dict(name='Student',email='',program='',semester='',institution='',dailyGoalHours=3.5,
               pomodoroMinutes=25,breakMinutes=5,defaultLang='en',defaultMode='simple')


DAYS = ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')


def local_time(s,instant=None):
    profile = (s.rows('profiles') or [{}])[0]
    try:
        zone = ZoneInfo(profile.get('timeZone','UTC'))
    except (ZoneInfoNotFoundError,ValueError):
        zone = timezone(timedelta(minutes=profile.get('offsetMinutes',0)))
    return (instant or datetime.now(timezone.utc)).astimezone(zone)


def today(s):
    return local_time(s).date()


def completed(task,day):
    return task['completed'] and (not task.get('weekly') or
                                  task.get('completedFor')==occurrence(day,task['day']))


def occurrence(day,weekday):
    return (day-timedelta(days=(day.weekday()-DAYS.index(weekday))%7)).isoformat()


def load(s):
    revision,email = s.sql('SELECT revision,email FROM users WHERE id=:owner').fetchone()
    profile = (s.rows('profiles') or [DEFAULT.copy()])[0]
    day = today(s)
    stats = analytics(s,profile['dailyGoalHours'],day)
    profile.update(streakDays=stats['streak'],email=email or profile['email'])
    data = {name:s.rows(table) for name,table in GROUPS.items()}
    for task in data['tasks']:
        task['completed'] = completed(task,day)
    for c in data['conversations']:
        c['messages'] = s.rows('messages','conversation=:key',key=c['id'])
    return dict(**data,decks=s.rows('decks'),account=s.owner,revision=revision,profile=profile,analytics=stats,documents=s.rows('documents'),
                quizHistory=s.rows('attempts'),theme=(s.rows('preferences') or [{'theme':'light'}])[0]['theme'])


def strings(row,keys,limit=256):
    require(isinstance(row,dict))
    for k in keys.split():
        require(isinstance(row.get(k),str) and len(row[k])<=limit and '\x00' not in row[k],f'Invalid {k}')


def versions(s,key):
    import json
    s.get('notes',key)
    rows = s.sql("""SELECT data,created_at FROM note_versions
                    WHERE owner=:owner AND note=:note
                    ORDER BY revision DESC LIMIT 20""",note=key)
    return [dict(json.loads(data),savedAt=str(stamp)) for data,stamp in rows]


def save(s,body):
    rev = body.get('revision')
    require(body.get('account')==s.owner,'Account changed. Reload before saving.',409)
    require(type(rev) is int)
    require(s.sql('UPDATE users SET revision=revision+1 WHERE id=:owner AND revision=:r',r=rev).rowcount,
            'Another tab saved changes. Copy unsaved edits before reloading.',409)
    from .study import ensure_pdf_subject
    ensure_pdf_subject(s)
    p = body.get('profile')
    strings(p,'name program semester institution email')
    require(p.get('defaultMode') in ('simple','detailed','exam') and p.get('defaultLang') in ('en','hi'))
    for k in ('dailyGoalHours','pomodoroMinutes','breakMinutes'):
        require(type(p.get(k)) in (int,float) and 0<p[k]<= (24 if k=='dailyGoalHours' else 180))
    require(type(p.get('notifications',True)) is bool)
    require(body.get('theme') in ('light','dark'))
    require(type(p.get('offsetMinutes',0)) is int and -840<=p.get('offsetMinutes',0)<=840)
    require(isinstance(p.get('timeZone','UTC'),str) and re.fullmatch(r'[A-Za-z0-9_+/-]{1,80}',p.get('timeZone','UTC')))
    s.put('profiles',dict(p,id='me'),name=p['name'])
    s.put('preferences',dict(id='me',theme=body['theme'],notifications=p.get('notifications',True)),theme=body['theme'])
    s.put('goals',dict(id='daily',minutes=round(p['dailyGoalHours']*60)),target=round(p['dailyGoalHours']*60))
    day = today(s)
    decks = body.get('decks')
    require(isinstance(decks,list) and 0<len(decks)<=150)
    existing = {d['id']:d for d in s.rows('decks')}
    deck_positions = {k:i for i,k in enumerate(existing)}
    deck_ids = set()
    for index,deck in enumerate(decks):
        strings(deck,'id title description subjectId')
        require(deck['subjectId'] in SUBJECTS and deck['id'] not in deck_ids and re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',deck['id']))
        deck_ids.add(deck['id'])
        if existing.get(deck['id'])!=deck or deck_positions.get(deck['id'])!=index:
            s.put('decks',deck,title=deck['title'],position_idx=index)
    require('deck_os' in deck_ids)
    require(isinstance(body.get('reviews',{}),dict))
    message_ids = set()
    for group,table in GROUPS.items():
        items = body.get(group)
        require(isinstance(items,list) and len(items)<=2000)
        previous = {r['id']:r for r in s.rows(table)}
        positions = {key:i for i,key in enumerate(previous)}
        if table=='conversations':
            for c in previous.values():
                c['messages'] = s.rows('messages','conversation=:key',key=c['id'])
        seen = set()
        for pos,item in enumerate(items):
            strings(item,'id')
            key = item['id']
            require(re.fullmatch(r'[\w-]{1,80}',key) and key not in seen)
            seen.add(key)
            old = previous.get(key)
            if old==item and positions.get(key)==pos and table not in ('cards','conversations'):
                continue
            fields = dict(position_idx=pos)
            if table in ('notes','tasks','conversations'):
                strings(item,'title subjectId')
                require(item['subjectId'] in SUBJECTS)
            if table=='notes':
                strings(item,'folder updatedAt')
                strings(item,'content',150000)
                require(type(item.get('pinned')) is bool and isinstance(item.get('tags'),list)
                        and all(isinstance(t,str) and len(t)<=100 for t in item['tags']))
                folder = item['folder']
                s.put('folders',dict(id=folder),name=folder)
                fields.update(folder=folder,subject=item['subjectId'])
                if old and old!=item:
                    s.put('note_versions',dict(snapshot=old,revision=rev),note=key,revision=rev)
            elif table=='tasks':
                strings(item,'day timeSlot')
                require(item.get('priority') in ('low','medium','high') and type(item.get('completed')) is bool
                        and type(item.get('durationMin')) is int and 0<item['durationMin']<=1440
                        and item.get('type') in ('lecture','practice','assignment','reading'))
                require(item['day'] in DAYS and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',item['timeSlot']))
                require(type(item.get('weekly',False)) is bool)
                if item.get('weekly'):
                    item['completedFor'] = occurrence(day,item['day']) if item['completed'] else None
                fields.update(day=item['day'],subject=item['subjectId'])
            elif table=='cards':
                strings(item,'front back',10000)
                require(item.get('deckId') in deck_ids)
                for k,v in dict(ease=2.5,intervalDays=1,reps=0,dueDate=day.isoformat()).items():
                    item[k] = old[k] if old else v
                ratings = body.get('reviews',{}).get(key,[])
                require(isinstance(ratings,list) and len(ratings)<=100)
                for rating in ratings:
                    item = schedule(item,rating,day)
                    s.put('reviews',dict(cardId=key,quality=rating),card=key,quality=rating)
                fields.update(deck=item['deckId'],due=item['dueDate'])
            elif table=='nodes':
                strings(item,'label color')
                strings(item,'note',50000)
                require((item.get('parentId') is None if key=='mm_root' else item.get('parentId') in seen-{key})
                        and all(type(item.get(k)) in (int,float) for k in ('x','y'))
                        and re.fullmatch('#[0-9a-fA-F]{6}',item['color']))
                fields.update(map_id='main',parent=item.get('parentId'))
            else:
                fields.update(title=item['title'])
                item = item.copy()
                messages = item.pop('messages',None)
                require(isinstance(messages,list))
                for msg in messages:
                    strings(msg,'id')
                    require(msg['id'] and msg['id'] not in message_ids,'Duplicate message ID')
                    message_ids.add(msg['id'])
                if old and old['messages']==messages and dict(old,messages=None)==dict(item,messages=None) and positions.get(key)==pos:
                    continue
                s.sql('DELETE FROM messages WHERE owner=:owner AND conversation=:c',c=key)
            s.put(table,item,**fields)
            if table=='conversations':
                for i,msg in enumerate(messages):
                    strings(msg,'id timestamp')
                    strings(msg,'content',100000)
                    require(msg.get('role') in ('user','assistant'))
                    s.put('messages',msg,conversation=key,position=i,position_idx=i)
        if table=='nodes':
            require('mm_root' in seen)
        for key in previous.keys()-seen:
            s.sql(f'DELETE FROM {table} WHERE owner=:owner AND id=:key',key=key)
    for key in existing.keys()-deck_ids:
        s.sql('DELETE FROM decks WHERE owner=:owner AND id=:key',key=key)
    return dict(revision=rev+1,flashcards=s.rows('cards'))

def create_profile(s,body):
    """First sign-in only. Serialize against workspace saves and never replace a profile."""
    strings(body,'name program defaultLang timeZone',100)
    name = body['name'].strip()
    require(0<len(name)<=80,'Enter a display name')
    require(body['defaultLang'] in ('en','hi'))
    require(re.fullmatch(r'[A-Za-z0-9_+/-]{1,80}',body['timeZone']))
    offset = body.get('offsetMinutes')
    require(type(offset) is int and -840<=offset<=840)
    s.sql('UPDATE users SET revision=revision+1 WHERE id=:owner')
    require(not s.rows('profiles'),'Profile already created. Reload to continue.',409)
    profile = dict(DEFAULT,id='me',name=name,program=body['program'].strip(),
                   defaultLang=body['defaultLang'],timeZone=body['timeZone'],offsetMinutes=offset)
    s.put('profiles',profile,name=name)
    return {'created':True}
