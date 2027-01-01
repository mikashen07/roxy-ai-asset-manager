// SPDX-License-Identifier: GPL-3.0-only
using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Security.Cryptography;
using System.Reflection;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using Microsoft.Win32;
[assembly: AssemblyVersion("2.1.9.0")]
[assembly: AssemblyFileVersion("2.1.9.0")]
[assembly: AssemblyTitle("Roxy 图书馆 · 离线安装程序")]
[assembly: AssemblyProduct("Roxy 图书馆")]
class Setup:Form {
 const string Id="Roxy.Library.SourceCandidate.219",ProductLabel="Roxy 图书馆（源码候选版）",Reg=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\"+Id;
 const string App="Roxy图书馆.exe",Un="卸载 Roxy 图书馆.exe",Marker=".roxy-library-x64",Data="RoxyData",Title="Roxy 图书馆  2.1.9  ·  发行候选";
 static string Self=Application.ExecutablePath;
 static string StartLink=Join(Environment.GetFolderPath(Environment.SpecialFolder.Programs),ProductLabel+".lnk"),Desk=Join(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),ProductLabel+".lnk");
 static string Join(string d,string n){return Path.Combine(d,n);}
 static Stream Resource(string key){return Assembly.GetExecutingAssembly().GetManifestResourceStream(key);}
 static Dictionary<string,string> Files(){
 using(var s=new StreamReader(Resource("files")))return s.ReadToEnd().Split('\n').ToDictionary(x=>x.Substring(65),x=>x.Substring(0,64),StringComparer.OrdinalIgnoreCase);
 }
 static string Hex(byte[] b){return BitConverter.ToString(b).Replace("-","").ToLowerInvariant();}
 static string Hash(string path){using(var h=SHA256.Create())using(var s=File.OpenRead(path))return Hex(h.ComputeHash(s));}
 static string Installed(){
 using(var k=Registry.CurrentUser.OpenSubKey(Reg)){
 if(k==null)return "";
 if((string)k.GetValue("Owner")!=Id)throw new Exception("安装登记冲突，已停止。");
 return (string)k.GetValue("InstallLocation");
 }}
 static void Check(bool ok,string msg){if(!ok)throw new Exception(msg);}
 static bool Eq(string a,string b){return string.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
 static bool Exists(string f){return File.Exists(f)||Directory.Exists(f);}
 static void Safe(string path){
 for(string d=path;d!=null;d=Path.GetDirectoryName(d)){
 try{Check((File.GetAttributes(d)&FileAttributes.ReparsePoint)==0,"路径中存在重定向，请改用普通文件夹。");}
 catch(FileNotFoundException){}catch(DirectoryNotFoundException){}
 }}
 static bool Marked(string d){string m=Join(d,Marker);Safe(m);return File.Exists(m)&&new FileInfo(m).Length<100&&File.ReadAllText(m)==Id;}
 static string Root(string path){
 path=path.Trim().TrimEnd('\\');
 Check(Path.IsPathRooted(path)&&path.Length>3&&path[1]==':'&&path[2]=='\\'&&!path.Substring(2).Contains(":")&&path.IndexOfAny(new[]{'"','*','?','/','%','\r','\n'})<0,"请选择本地磁盘上的完整文件夹路径。");
 string d=Path.GetFullPath(path);
 Check(d.Length<=140&&d.Length>3&&d.Split('\\').All(x=>!Eq(x,Data)&&!x.EndsWith(".")&&!x.EndsWith(" ")),"请选择较短的独立目录，不能安装到 RoxyData 中。");
 Safe(d);
 Check(!File.Exists(d),"目标位置是一个文件。");
 for(var p=Path.GetDirectoryName(d);p!=null;p=Path.GetDirectoryName(p))Check(!File.Exists(Join(p,App)),"请勿安装到另一份 Roxy 内。");
 return d;
 }
 static void CheckClosed(string d){
 if(File.Exists(Join(d,App)))try{using(var f=File.Open(Join(d,App),FileMode.Open,FileAccess.ReadWrite,FileShare.None)){}}
 catch(IOException){throw new Exception("安装版正在使用，请保存工作并退出后再试。");}
 }
 static string Args(string d){return "--user-data-dir=\""+Join(d,Data+@"\Profile")+"\"";}
 static bool Link(string path,string d,bool create){
 if(!File.Exists(path)&&!create)return false;
 Safe(path);
 dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
 dynamic l=shell.CreateShortcut(path);
 if(!create)return Eq((string)l.TargetPath,Join(d,App))&&Eq((string)l.Arguments,Args(d))&&(string)l.Description==ProductLabel;
 Check(!Exists(path),"快捷方式已存在。");
 l.TargetPath=Join(d,App);l.Arguments=Args(d);l.Description=ProductLabel;l.WorkingDirectory=d;l.IconLocation=Join(d,App)+",0";l.Save();return true;
 }
 static void ShowError(Exception e){MessageBox.Show(e.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
 [STAThread]static void Main(string[] args){
 Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
 using(var mutex=new Mutex(false,@"Local\"+Id)){
 try{
 try{if(!mutex.WaitOne(args.Length==2?10000:0))return;}catch(AbandonedMutexException){}
#if REMOVE
 Remove(args);
#else
 Application.Run(new Setup());
#endif
 }catch(Exception e){ShowError(e);}
 }}
#if REMOVE
 static void Remove(string[] args){
 string d=Root(Installed()),origin=Join(d,Un);
 Check(Marked(d)&&File.Exists(origin)&&Hash(Self)==Hash(origin),"无法核实安装记录，未卸载。");
 if(Eq(Self,origin)){
 if(MessageBox.Show("卸载 Roxy 图书馆（源码候选版）？\n\n"+d+"\n\n只移除程序和安装版快捷方式。保留 RoxyData、已修改文件及其他内容。",Title,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
 CheckClosed(d);
 string tmp=Join(Path.GetTempPath(),"RoxyRCRemove-"+Guid.NewGuid().ToString("N")+".exe");
 File.Copy(Self,tmp,false);
 Process.Start(new ProcessStartInfo(tmp,"/finish "+Process.GetCurrentProcess().Id){UseShellExecute=false,WorkingDirectory=Path.GetTempPath()});return;
 }
 Check(args.Length==2&&args[0]=="/finish"&&Eq(Path.GetDirectoryName(Self),Path.GetTempPath().TrimEnd('\\')),"请从 Windows 已安装的应用中卸载。");
 CheckClosed(d);var files=Files();
 var targets=new List<string>();var dirs=new HashSet<string>();
 foreach(var kv in files){
 string f=Join(d,kv.Key);Safe(f);
 if(File.Exists(f)&&Hash(f)==kv.Value)targets.Add(f);
 for(string p=Path.GetDirectoryName(f);!Eq(p,d);p=Path.GetDirectoryName(p))dirs.Add(p);
 }
 foreach(string f in targets)File.Delete(f);
 foreach(string p in dirs.OrderByDescending(x=>x.Length))if(Directory.Exists(p)&&!Directory.EnumerateFileSystemEntries(p).Any())Directory.Delete(p);
 foreach(string l in new[]{Desk,StartLink})if(Link(l,d,false))File.Delete(l);
 File.Delete(origin);
 if(Eq(Installed(),d))Registry.CurrentUser.DeleteSubKey(Reg,false);
 if(!Directory.Exists(Join(d,Data)))File.Delete(Join(d,Marker));
 if(!Directory.EnumerateFileSystemEntries(d).Any())Directory.Delete(d);
 MessageBox.Show("卸载完成。已有馆藏和个人文件已保留。",Title);
 }
#else

 TextBox dest=new TextBox();Button choose=new Button(),go=new Button(),cancel=new Button();
 CheckBox desk=new CheckBox(),launch=new CheckBox();Label note=new Label();ProgressBar progress=new ProgressBar();
 volatile bool abort,busy,committing;bool done;
 string old;
 T Add<T>(T c,string text,int x,int y,int w,int h)where T:Control{
 c.SetBounds(x,y,w,h);c.Text=text;Controls.Add(c);return c;
 }
 Setup(){
 old=Installed();Text=Title+"  ·  离线安装";Icon=Icon.ExtractAssociatedIcon(Self);
 AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96,96);
 Font=new Font("Microsoft YaHei UI",9.5f);BackColor=Color.White;
 ClientSize=new Size(558,344);StartPosition=FormStartPosition.CenterScreen;FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;
 var heading=Add(new Label(),"Roxy 图书馆",24,19,300,40);heading.Font=new Font(Font.FontFamily,19,FontStyle.Bold);heading.ForeColor=Color.FromArgb(73,64,176);
 Add(new Label(),"2.1.9    /    Windows x64",340,33,190,28).TextAlign=ContentAlignment.TopRight;
 Add(new Label(),"仅为当前用户安装，约需 1.2 GB。安装版与便携版分开使用。",27,66,508,28);
 Add(new Label(),"安装位置",27,107,200,23);
 Add(dest,old==""?Join(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Roxy Library Source RC"):old,28,133,414,29);dest.AccessibleName="安装位置";
 Add(choose,"浏览…",451,130,79,32);dest.ReadOnly=old!="";choose.Enabled=old=="";
 choose.Click+=delegate{using(var f=new FolderBrowserDialog()){f.Description="选择安装位置的上级目录，将自动添加 Roxy Library 子目录";if(f.ShowDialog(this)==DialogResult.OK)dest.Text=Eq(Path.GetFileName(f.SelectedPath),"Roxy Library")?f.SelectedPath:Join(f.SelectedPath,"Roxy Library");}};
 Add(desk,"创建桌面快捷方式",28,174,230,28);desk.Checked=old==""||Link(Desk,old,false);
 Add(launch,"完成后启动 Roxy",280,174,244,28);launch.Checked=true;
 Add(note,"开始菜单将添加安装版入口。卸载时保留 RoxyData 馆藏。",27,213,505,43);
 Add(progress,"",28,256,501,6);progress.Visible=false;
 Add(cancel,"取消",310,282,90,38);Add(go,old==""?"立即安装":"修复安装",409,282,120,38);
 go.BackColor=Color.FromArgb(82,74,198);go.ForeColor=Color.White;go.FlatStyle=FlatStyle.Flat;go.FlatAppearance.BorderSize=0;
 AcceptButton=go;CancelButton=cancel;
 cancel.Click+=delegate{Close();};
 FormClosing+=(sender,e)=>{if(busy){e.Cancel=true;if(!committing){abort=true;cancel.Enabled=false;note.Text="正在取消…";}}};
 go.Click+=delegate{
 if(done){Finish();return;}
 string d=dest.Text;bool desktop=desk.Checked;last=-1;busy=true;abort=committing=false;go.Enabled=choose.Enabled=dest.Enabled=desk.Enabled=false;progress.Visible=true;progress.Value=0;
 var worker=new Thread(delegate(){try{Install(d,desktop);BeginInvoke(new Action(Success));}
 catch(Exception ex){BeginInvoke(new Action(()=>{busy=false;go.Enabled=dest.Enabled=cancel.Enabled=desk.Enabled=true;choose.Enabled=old=="";progress.Visible=false;note.Text=ex is OperationCanceledException?"已取消。":ex.Message;if(ex is OperationCanceledException)Close();}));}});
 worker.SetApartmentState(ApartmentState.STA);worker.Start();
 };
 }
 void Success(){busy=false;done=true;go.Enabled=true;cancel.Visible=false;progress.Value=100;note.Text="安装完成。可从开始菜单打开 Roxy 图书馆（源码候选版）。";go.Text="完成";if(launch.Checked)Finish();}
 void Finish(){if(launch.Checked)try{string d=Installed();Process.Start(new ProcessStartInfo(Join(d,App),Args(d)){WorkingDirectory=d,UseShellExecute=false});}catch(Exception e){ShowError(e);}Close();}
 int last=-1;
 void UpdateStep(int n,string msg){
 if(abort&&!committing)throw new OperationCanceledException();
 if(n==last)return;last=n;BeginInvoke(new Action(()=>{progress.Value=n;note.Text=msg;}));
 }
 void Install(string input,bool desktop){
 string d=Root(input);Check(Eq(Installed(),old),"安装记录已变化，请重新打开安装程序。");
 bool present=Directory.Exists(d),marked=Marked(d);
 Check(old==""||(Eq(old,d)&&marked),"安装记录与目录不一致，请核对安装路径。");
 if(old==""&&present&&!marked)Check(!Directory.EnumerateFileSystemEntries(d).Any(),"请选择空文件夹，不能覆盖已有文件或便携版。");
 if(old==""&&marked)Check(!Exists(Join(d,App))&&!Exists(Join(d,Un)),"此文件夹还有旧版程序，请选择空文件夹。");
 CheckClosed(d);Safe(Join(d,Data));Safe(Join(d,Data+@"\Profile"));
 var files=Files();
 foreach(var l in new[]{StartLink,Desk})if(l==StartLink||desktop)Check(!Exists(l)||(old!=""&&Link(l,d,false)),"已有同名快捷方式，未覆盖。");
 var drive=new DriveInfo(Path.GetPathRoot(d));
 Check(drive.DriveType==DriveType.Fixed||drive.DriveType==DriveType.Removable,"请选择本地磁盘。");
 Check(drive.AvailableFreeSpace>1350000000L,"空间不足，请至少预留 1.35 GB。");
 var owned=new List<string>();var created=new List<string>();var links=new List<string>();
 bool success=false,registered=false;
 string stage=Join(d,".stage-"+Guid.NewGuid().ToString("N").Substring(0,10));
 var buf=new byte[262144];long offset=0;
 try{
 UpdateStep(0,"正在核对离线安装包…");
 Directory.CreateDirectory(stage);
 using(var payload=Resource("payload")){
 using(var h=SHA256.Create()){
 int n;
 while((n=payload.Read(buf,0,buf.Length))>0){h.TransformBlock(buf,0,n,buf,0);UpdateStep((int)(payload.Position*21/payload.Length),"正在核对离线安装包…");}
 h.TransformFinalBlock(buf,0,0);
 Check(Hex(h.Hash)=="6d6a011f4916ef0ca5e9b420061e390a4bca0251b4e4d51676d4bff60d8acf17","安装包校验失败，请重新取得完整文件。");
 }
 payload.Position=0;
 using(var zip=new ZipArchive(payload,ZipArchiveMode.Read)){
 Check(zip.Entries.Count==files.Count,"文件数量不符。");
 foreach(var entry in zip.Entries){
 string rel=entry.FullName.Substring(5).Replace('/','\\');
 Check(files.ContainsKey(rel),"文件清单不符。");
 string tmp=Join(stage,rel);
 Directory.CreateDirectory(Path.GetDirectoryName(tmp));
 using(var src=entry.Open())using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
 owned.Add(tmp);int n;
 while((n=src.Read(buf,0,buf.Length))>0){output.Write(buf,0,n);offset+=n;UpdateStep(21+(int)(offset*65/1263777497L),"正在安装程序和内置资源…");}
 }
 Check(Hash(tmp)==files[rel],"解压校验失败，已停止安装。");
 }
 }}
 string remover=Join(stage,Un);
 using(var stream=Resource("uninst"))using(var file=File.Open(remover,FileMode.CreateNew)){owned.Add(remover);stream.CopyTo(file);}
 files.Add(Un,Hash(remover));
 UpdateStep(88,"正在核对安装位置…");
 foreach(var kv in files){
 string file=Join(d,kv.Key);Safe(file);
 if(Exists(file))Check(old!=""&&File.Exists(file)&&Hash(file)==kv.Value,"目标中有其他文件或已修改的程序。未覆盖，请核对安装目录。");
 UpdateStep(90,"正在核对安装位置…");
 }
 CheckClosed(d);UpdateStep(93,"正在完成安装…");committing=true;
 if(!marked){string m=Join(d,Marker);using(var w=new StreamWriter(File.Open(m,FileMode.CreateNew))){created.Add(m);w.Write(Id);}}
 foreach(string rel in files.Keys){
 string f=Join(d,rel);if(File.Exists(f))continue;
 Directory.CreateDirectory(Path.GetDirectoryName(f));Safe(f);File.Move(Join(stage,rel),f);created.Add(f);
 }
 foreach(string link in new[]{StartLink,Desk})if((link==StartLink||desktop)&&!Exists(link)){
 Directory.CreateDirectory(Path.GetDirectoryName(link));Link(link,d,true);links.Add(link);
 }
 if(old==""){
 Check(Installed()=="","安装记录发生冲突。");
 using(var k=Registry.CurrentUser.CreateSubKey(Reg)){
 registered=true;k.SetValue("Owner",Id);k.SetValue("DisplayName",ProductLabel);k.SetValue("DisplayVersion","2.1.9");k.SetValue("InstallLocation",d);k.SetValue("UninstallString","\""+Join(d,Un)+"\"");k.SetValue("DisplayIcon",Join(d,App));k.SetValue("NoModify",1);k.SetValue("NoRepair",1);k.SetValue("EstimatedSize",1234430);
 }}
 if(!desktop&&old!=""&&Link(Desk,d,false))File.Delete(Desk);
 success=true;
 }finally{
 if(!success){
 if(registered)Registry.CurrentUser.DeleteSubKey(Reg,false);
 foreach(string l in links)if(Link(l,d,false))File.Delete(l);
 foreach(string f in created.AsEnumerable().Reverse())File.Delete(f);
 }
 foreach(string f in owned)if(File.Exists(f))File.Delete(f);
 var dirs=new HashSet<string>();
 foreach(string f in owned.Concat(created))for(string p=Path.GetDirectoryName(f);p!=null&&!Eq(p,d);p=Path.GetDirectoryName(p))dirs.Add(p);
 dirs.Add(stage);if(!present&&!success)dirs.Add(d);
 foreach(string dir in dirs.OrderByDescending(x=>x.Length))try{if(Directory.Exists(dir)&&!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);}catch(IOException){}
 }
 }
#endif
}

