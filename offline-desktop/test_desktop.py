import unittest
from unittest.mock import MagicMock, patch
from contextlib import ExitStack
import desktop as app

class DesktopTests(unittest.TestCase):
    def test_node_bridge(self):
        demo=next(p for p in app.invoke({'action':'list'}, print)['projects'] if p['demo'])
        data=app.invoke(dict(demo,action='view'),print)
        self.assertEqual(len(data['rows']),3)
        with self.assertRaisesRegex(RuntimeError,'read-only'):
            app.invoke(dict(demo,action='run'),print)

    def test_preview(self):
        self.assertIn('src/a.js',app.render_draft('{"files":[{"path":"src/a.js","content":"sample"}]}'))
        self.assertEqual(app.render_draft('legacy'), 'legacy')
        info={'version':'v1','issues':[], 'proposal':{'ready':False,'changes':[dict(path='a',content='new',verdict='revise',feedback='check')],'after':[]},'originals':[dict(path='a',content='old')]}
        summary=app.quality_text(info)
        for label in ['Blocked','old','new','check']:
            self.assertIn(label,summary)

    def test_control_states(self):
        with ExitStack() as stack:
            for w in ['tk.Frame','tk.Label','tk.StringVar','ttk.Style','ttk.Label','ttk.Frame','ttk.Button','ttk.Combobox','ttk.Notebook','ttk.Treeview','ScrolledText']:
                stack.enter_context(patch('desktop.'+w,side_effect=lambda *a,**kw:MagicMock()))
            stack.enter_context(patch.object(app.Desk,'call'))
            desk=app.Desk(MagicMock())
            row=dict(id='task-1',instruction='draft',author='a',reviewer='b',needs=[],state='reviewed',token='test')
            desk.tasks.selection.return_value=['task-1']
            def state(key,expected):
                desk.buttons[key].configure.assert_called_with(state=expected)
            desk.show(dict(goal='sample',demo=True,rows=[row]))
            for key in ['run','accept','revise','apply','preview']:
                state(key,'disabled')
            desk.show(dict(goal='real',demo=False,rows=[row]))
            state('accept','normal')
            state('preview','disabled')
            row['state']='accepted'
            desk.show(dict(goal='real',demo=False,rows=[row],active='source'))
            state('preview','normal')
            state('accept','disabled')
            state('validate','normal')
            desk.busy=True
            desk.enable()
            for key in desk.buttons:
                state(key,'disabled')

    def test_cancel_and_confirmation(self):
        desk=app.Desk.__new__(app.Desk)
        desk.win=MagicMock()
        desk.pending='reviewed-token'
        desk.quality=MagicMock()
        with patch('desktop.messagebox.askyesno',return_value=False):
            desk.apply()
            desk.quality.assert_not_called()
        with patch('desktop.messagebox.askyesno',return_value=True):
            desk.apply()
            desk.quality.assert_called_once_with('apply',token='reviewed-token')

if __name__=='__main__':
    unittest.main()
