"""Machayenge R13. File-based desktop client, no web listener."""
import json
import os
from pathlib import Path
import queue
import shutil
import subprocess
import threading
import tkinter as tk
from tkinter import ttk, messagebox, simpledialog
from tkinter.scrolledtext import ScrolledText

ROOT = Path(__file__).resolve().parent
INK, MUTED, NAVY, BG, BLUE = '#172940', '#50657b', '#142a42', '#eff3f8', '#314cc4'

def invoke(request, progress):
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Install Node.js 22 or 24 and reopen Machayenge.')
    with subprocess.Popen([node, str(ROOT / 'desktop.mjs')], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          encoding='utf-8', errors='replace', creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)) as proc:
        proc.stdin.write(json.dumps(request))
        proc.stdin.close()
        result, error = None, ''
        for line in proc.stdout:
            try:
                event = json.loads(line)
            except ValueError:
                error = line.strip() or error
                continue
            if 'message' in event:
                progress(event['message'])
            if 'error' in event:
                error = event['error']
            if 'result' in event:
                result = event['result']
        if proc.wait() or result is None:
            raise RuntimeError(error or 'The local coordinator did not return a result.')
        return result

def render_draft(raw):
    try:
        files = json.loads(raw)['files']
        return '\n\n'.join(f"── {f['path']} ──\n{f['content']}" for f in files)
    except (KeyError, TypeError, ValueError):
        return raw

def findings(items):
    return '\n'.join(f"{i['severity'].upper()}  {i['path']}  ·  {i['code']}\n{i['message']}\n" for i in items) or 'No findings from the supported static checks.'

def quality_text(result):
    text = result['version']+'   /   Static validation only. No code was run.\n\n'+findings(result['issues'])
    p = result.get('proposal')
    if p:
        originals = {f['path']:f['content'] for f in result['originals']}
        text += '\n\nREPAIR    '+('Ready for human approval' if p['ready'] else 'Blocked')
        for c in p['changes']:
            text += f"\n\n{c['path']}\n\nORIGINAL\n{originals[c['path']]}\n\nPROPOSED\n{c['content']}\n\nREVIEW · {c['verdict']}\n{c['feedback']}"
        text += '\n\nAFTER PROPOSED CHANGES\n'+findings(p['after'])
    return text

class Desk:
    def __init__(self, win):
        self.win = win
        win.title('Machayenge  /  Local workspace')
        win.geometry('1120x740')
        win.minsize(900,610)
        win.configure(bg=BG)
        win.protocol('WM_DELETE_WINDOW', self.close)
        self.events = queue.Queue()
        self.busy = False
        self.project = None
        self.pending = None
        self.projects = []
        self.unsaved = set()
        self.initial = ''
        self.buttons = {}
        self.selected = None
        style = ttk.Style()
        style.theme_use('clam')
        style.configure('.', font=('Segoe UI',10), foreground=INK, background=BG)
        style.configure('TButton',padding=(10,7),background='white',borderwidth=1)
        style.map('TButton',background=[('active','#dae6ff')])
        style.configure('Primary.TButton',background=BLUE,foreground='white')
        style.map('Primary.TButton', background=[('disabled','#adb8ce'),('active','#203694')],foreground=[('disabled','white')])
        style.configure('TNotebook.Tab',padding=(16,9))
        style.map('TNotebook.Tab',background=[('selected','white')],foreground=[('selected',BLUE)])
        style.configure('Treeview',rowheight=32,fieldbackground='white',background='white')
        style.map('Treeview',background=[('selected','#d6e4ff')],foreground=[('selected',INK)])
        header=tk.Frame(win,bg=NAVY)
        header.pack(fill='x')
        tk.Label(header,text='Machayenge   /   R13',bg=NAVY,fg='white',font=('Segoe UI',15,'bold')).pack(side='left',padx=20,pady=10)
        tk.Label(header,text='LOCAL WORKSPACE',bg=NAVY,fg='#91ebca',font=('Segoe UI',10,'bold')).pack(side='right',padx=20)
        self.status=tk.StringVar(value='Starting…')
        ttk.Label(win,textvariable=self.status,anchor='w',padding=8).pack(side='bottom',fill='x')
        top=ttk.Frame(win,padding=(16,10))
        top.pack(fill='x')
        self.picker=ttk.Combobox(top,state='readonly',width=44)
        self.picker.pack(side='left',fill='x',expand=True)
        self.picker.bind('<<ComboboxSelected>>',self.choose)
        self.button(top,'new','New project',self.new)
        self.button(top,'models','Check models',self.models)
        self.button(top,'run','Run / resume',self.run,True)
        self.title=tk.StringVar(value='Select a project')
        ttk.Label(win,textvariable=self.title,font=('Segoe UI',11,'bold'),padding=(18,2),wraplength=850).pack(fill='x')
        self.tabs=ttk.Notebook(win)
        self.tabs.pack(fill='both',expand=True,padx=16,pady=8)
        tasks,build,activity=[ttk.Frame(self.tabs,padding=10) for _ in range(3)]
        for pane,label in [(tasks,'Tasks & review'),(build,'Build & repair'),(activity,'Agents & activity')]:
            self.tabs.add(pane,text=label)
        bar=ttk.Frame(tasks)
        bar.pack(side='bottom',fill='x',pady=(8,0))
        self.button(bar,'accept','Accept draft',lambda:self.decide('accept'),True)
        self.button(bar,'revise','Request revision',lambda:self.decide('revise'))
        self.button(bar,'reload','Reload',self.reload)
        self.tasks=ttk.Treeview(tasks,columns=('task','status','author','reviewer','needs'),show='headings',height=5,selectmode='browse')
        for k,label,w in [('task','Assignment',350),('status','State',136),('author','Author',85),('reviewer','Reviewer',85),('needs','Needs',110)]:
            self.tasks.heading(k,text=label)
            self.tasks.column(k,width=w,minwidth=64,stretch=k=='task')
        self.tasks.pack(fill='x')
        self.tasks.bind('<<TreeviewSelect>>',self.select)
        self.detail=self.area(tasks)
        controls=ttk.Frame(build)
        controls.pack(fill='x')
        for key,label,fn in [('preview','Assemble',self.preview),('open','Open folder',self.open_folder),('validate','Validate',lambda:self.quality('validate')),('repair','Propose fixes',lambda:self.quality('repair')),('apply','Apply proposal',self.apply),('rollback','Rollback',self.undo)]:
            self.button(controls,key,label,fn,key=='apply')
        self.output=self.area(build)
        self.models_text=tk.StringVar(value='Qwen Coder 1.5B and 3B   ·   Click Check models to verify local availability.')
        ttk.Label(activity,textvariable=self.models_text,wraplength=790).pack(anchor='w')
        self.history=self.area(activity)
        self.win.after(80,self.poll)
        self.call('list',self.loaded)

    def button(self,parent,key,label,fn,primary=False):
        b=ttk.Button(parent,text=label,command=fn,style='Primary.TButton' if primary else 'TButton')
        b.pack(side='left',padx=4)
        self.buttons[key]=b

    def area(self,parent):
        widget=ScrolledText(parent,wrap='word',font=('Consolas',10),bg='white',fg=INK,relief='flat',padx=12,pady=12,height=6,state='disabled')
        widget.pack(fill='both',expand=True,pady=(8,0))
        return widget

    def write(self,target,value,append=False):
        target.configure(state='normal')
        if not append:
            target.delete('1.0','end')
        target.insert('end',value)
        if append:
            target.see('end')
        target.configure(state='disabled')

    def log(self,value):
        self.status.set(str(value).replace('\n',' ')[:120])
        self.write(self.history,str(value)+'\n',True)

    def enable(self):
        p=self.project or {}
        real=bool(p) and not p.get('demo')
        active=real and bool(p.get('active'))
        item=self.selected or {}
        can=real and bool(item.get('token')) and item.get('state')!='accepted'
        rules=dict(new=True,models=True,run=real,reload=bool(p.get('rows')),accept=can and not item.get('warnings'),
                   revise=can and item.get('round',0)<3,preview=real and bool(p.get('rows')) and all(r['state']=='accepted' for r in p['rows']),
                   open=active,validate=active,repair=active,apply=active and bool(self.pending),rollback=active)
        self.picker.configure(state='disabled' if self.busy else 'readonly')
        for k,b in self.buttons.items():
            b.configure(state='normal' if rules.get(k) and not self.busy else 'disabled')

    def call(self,action,callback,**args):
        if self.busy:
            return
        p=self.project or {}
        req=dict(action=action,goal=p.get('goal',''),demo=p.get('demo',False))
        req.update(args)
        self.busy=True
        self.enable()
        self.log('Working · '+action)
        def worker():
            try:
                data=invoke(req,lambda msg:self.events.put(('log',msg)))
                self.events.put(('ok',(callback,data)))
            except Exception as e:
                self.events.put(('error',str(e)))
        threading.Thread(target=worker,daemon=True).start()

    def poll(self):
        try:
            while not self.events.empty():
                kind,payload=self.events.get_nowait()
                if kind=='log':
                    if self.models_text.get().startswith('Checking Ollama'):
                        self.models_text.set('Model check failed. Open Ollama and try again.')
                    self.log(payload)
                    continue
                self.busy=False
                self.enable()
                if kind=='error':
                    if self.models_text.get().startswith('Checking Ollama'):
                        self.models_text.set('Model check failed. Open Ollama and try again.')
                    self.log(payload)
                    messagebox.showerror('Local workspace',payload,parent=self.win)
                else:
                    fn,data=payload
                    self.log('Ready')
                    fn(data)
        finally:
            self.win.after(80,self.poll)

    def loaded(self,data):
        self.projects=data['projects']
        self.initial=data['initial']
        self.projects.sort(key=lambda p:p['demo'])
        if self.projects:
            self.list_projects()
            self.picker.current(0)
            self.choose()
        else:
            self.unsaved.add(self.initial)
            self.show(dict(goal=self.initial,demo=False,rows=[]))

    def list_projects(self):
        self.picker['values']=[str(i+1)+'   '+('DEMO  ·  ' if p['demo'] else '')+' '.join(p['goal'].split())[:85] for i,p in enumerate(self.projects)]

    def choose(self,event=None):
        idx=self.picker.current()
        if idx<0 or self.busy:
            return
        p=self.projects[idx]
        self.project=None
        self.pending=None
        self.selected=None
        self.tasks.delete(*self.tasks.get_children())
        self.title.set('Loading project…')
        self.write(self.detail,'')
        self.write(self.output,'')
        if p['goal'] in self.unsaved and not p['demo']:
            self.show(dict(**p,rows=[]))
        else:
            self.call('view',self.show,**p)

    def new(self):
        box=tk.Toplevel(self.win)
        box.title('New project')
        box.transient(self.win)
        box.grab_set()
        ttk.Label(box,text='Enter one goal, up to 700 characters. The same goal resumes its project.',padding=12).pack()
        field=tk.Text(box,width=65,height=6,wrap='word',font=('Segoe UI',11))
        field.pack(padx=14)
        field.insert('1.0',self.initial)
        field.tag_add('sel','1.0','end')
        field.focus_set()
        def begin():
            goal=field.get('1.0','end').strip()
            if not 1<=len(goal.encode('utf-16-le'))//2<=700:
                messagebox.showerror('Goal','Enter 1–700 characters.',parent=box)
                return
            box.destroy()
            for i,p in enumerate(self.projects):
                if p['goal']==goal and not p['demo']:
                    self.picker.current(i)
                    self.choose()
                    return
            self.unsaved.add(goal)
            self.show(dict(goal=goal,demo=False,rows=[]))
        ttk.Button(box,text='Use goal',command=begin).pack(pady=12)

    def show(self,p):
        self.project=p
        if p['rows'] and not p['demo']:
            self.unsaved.discard(p['goal'])
        self.selected=None
        self.pending=None
        item=dict(goal=p['goal'],demo=p['demo'])
        if item not in self.projects:
            self.projects.append(item)
        self.list_projects()
        self.picker.current(self.projects.index(item))
        self.tabs.select(0)
        self.title.set(('Scripted demo  ·  Read only   /   ' if p['demo'] else '')+p['goal'][:130])
        self.tasks.delete(*self.tasks.get_children())
        for row in p['rows']:
            self.tasks.insert('','end',iid=row['id'],values=(row['id']+'   '+row['instruction'],row['state'],row['author'].split(':')[-1],row['reviewer'].split(':')[-1],', '.join(map(str,row['needs'])) or '—'))
        if p['rows']:
            self.tasks.selection_set(p['rows'][0]['id'])
            self.select()
        else:
            self.write(self.detail,'Click Run / resume to plan and assign this project using local Ollama.')
        self.write(self.output,p.get('active') or 'Accept every task to enable assembly. The demo cannot create a build.')
        self.enable()
        self.log('Demo · Choose New project for your own goal.' if p['demo'] else f"{len(p['rows'])} tasks · {p.get('versions',0)} active history entries")

    def select(self,event=None):
        ids=self.tasks.selection()
        if not ids or not self.project:
            return
        r=next((r for r in self.project['rows'] if r['id']==ids[0]),None)
        if not r:
            return
        self.selected=r
        parts=[r['instruction'],r['state'].upper()+'   /   '+r['id']]
        if r.get('detail') and r.get('detail')!=r.get('feedback'):
            parts.append(r['detail'])
        parts.extend(r.get('warnings',[]))
        if 'draft' in r:
            parts.extend(['AUTHOR   '+r['author'],render_draft(r['draft']),'REVIEWER   '+r['reviewer'],r['feedback']])
        self.write(self.detail,'\n\n'.join(parts))
        self.enable()

    def reload(self):
        self.call('view',self.show)

    def run(self):
        self.tabs.select(2)
        self.call('run',self.show)

    def models(self):
        self.tabs.select(2)
        self.models_text.set('Checking Ollama on this computer…')
        def display(rows):
            self.models_text.set('     '.join(m['name']+(' available' if m['installed'] else ' missing') for m in rows))
        self.call('models',display)

    def decide(self,action):
        item=self.selected
        label='Accept this exact draft and resume dependencies?' if action=='accept' else 'Describe the change for the two local models.'
        note=simpledialog.askstring('Task '+item['id'],label+'\nEnter a reason.',parent=self.win)
        if note and note.strip():
            self.tabs.select(2)
            self.call(action,self.show,id=item['id'],token=item['token'],note=note.strip())

    def preview(self):
        def ask(p):
            lines='\n'.join(f"{f['task']}   {f['path']}   {f['bytes']} bytes" for f in p['files'])
            if messagebox.askyesno('Create a new version?',lines+'\n\nBuild from these approvals and run static checks? Manual edits stay in older folders.',default='no',parent=self.win):
                self.quality('build',token=p['token'])
        self.call('preview',ask)

    def quality(self,action,**args):
        self.pending=None
        def display(result):
            self.show(result['project'])
            self.tabs.select(1)
            self.write(self.output,quality_text(result))
            if result.get('proposal',{}).get('ready'):
                self.pending=result['token']
            self.enable()
        self.call(action,display,**args)

    def apply(self):
        if messagebox.askyesno('Confirm repair','Create a new version with the exact proposal displayed?',default='no',parent=self.win):
            self.quality('apply',token=self.pending)

    def undo(self):
        if messagebox.askyesno('Rollback','Deactivate the current version? Its files will remain on disk.',default='no',parent=self.win):
            self.call('rollback',self.show,active=self.project['active'])

    def open_folder(self):
        path=Path(self.project['active'])
        if not path.is_dir() or path.is_symlink():
            messagebox.showerror('Folder','Reload this project first.')
        elif os.name=='nt':
            os.startfile(str(path))
        else:
            messagebox.showinfo('Source folder',str(path))

    def close(self):
        if self.busy:
            messagebox.showinfo('Working','Please let the current operation finish before closing.')
        else:
            self.win.destroy()

if __name__=='__main__':
    window=tk.Tk()
    Desk(window)
    window.mainloop()
