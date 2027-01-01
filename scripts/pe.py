# SPDX-License-Identifier: GPL-3.0-only
import ctypes as ct,struct,sys,hashlib
from pathlib import Path
kernel=ct.WinDLL('kernel32',use_last_error=True)
ptr=ct.c_void_p
def api(name,restype,*args):
 f=getattr(kernel,name)
 f.argtypes=args;f.restype=restype
 return f
def resources(path):
 h=api('LoadLibraryExW',ptr,ct.c_wchar_p,ptr,ct.c_ulong)(str(path),None,0x22)
 if not h:raise ct.WinError(ct.get_last_error())
 items={}
 @ct.WINFUNCTYPE(ct.c_bool,ptr,ptr,ptr,ct.c_ushort,ptr)
 def lang(_,k,n,l,c):
  z=api('FindResourceExW',ptr,ptr,ptr,ptr,ct.c_ushort)(h,k,n,l)
  size=api('SizeofResource',ct.c_ulong,ptr,ptr)(h,z)
  data=api('LockResource',ptr,ptr)(api('LoadResource',ptr,ptr,ptr)(h,z))
  items[(k if k<65536 else ct.wstring_at(k),n if n<65536 else ct.wstring_at(n),l)]=ct.string_at(data,size)
  return True
 @ct.WINFUNCTYPE(ct.c_bool,ptr,ptr,ptr,ptr)
 def nm(_,k,n,c):
  api('EnumResourceLanguagesW',ct.c_int,ptr,ptr,ptr,ptr,ptr)(h,k,n,lang,None)
  return True
 @ct.WINFUNCTYPE(ct.c_bool,ptr,ptr,ptr)
 def ty(_,k,c):
  api('EnumResourceNamesW',ct.c_int,ptr,ptr,ptr,ptr)(h,k,nm,None)
  return True
 api('EnumResourceTypesW',ct.c_int,ptr,ptr,ptr)(h,ty,None)
 api('FreeLibrary',ct.c_int,ptr)(h)
 return items

def brand(exe,ico):
 before=resources(exe)
 assert set(k for k in before if k[0] in (3,14,16))=={(k,i,1033) for k in (3,14,16) for i in range(1,8 if k==3 else 2)}
 icon=ico.read_bytes()
 group=bytearray(icon[:6])
 ver=before[16,1,1033]
 fixed=ver.index(b'\xbd\x04\xef\xfe')
 version=struct.pack('<II',0x00020001,9<<16)
 ver=ver[:fixed+8]+version*2+ver[fixed+24:]
 ver=ver.replace('1.2.0.0'.encode('utf-16le'),'2.1.9.0'.encode('utf-16le'))
 assert ver.count('2.1.9.0'.encode('utf-16le'))==2
 changes={(16,1,1033):ver}
 for i in range(7):
  offset=6+16*i
  n,j=struct.unpack_from('<II',icon,offset+8)
  changes[3,i+1,1033]=icon[j:j+n]
  group.extend(icon[offset:offset+12]+struct.pack('<H',i+1))
 changes[14,1,1033]=bytes(group)
 h=api('BeginUpdateResourceW',ptr,ct.c_wchar_p,ct.c_int)(str(exe),0)
 if not h:raise ct.WinError(ct.get_last_error())
 ok=False
 try:
  for k,b in changes.items():
   if not api('UpdateResourceW',ct.c_int,ptr,ptr,ptr,ct.c_ushort,ptr,ct.c_ulong)(h,*k,b,len(b)):raise ct.WinError(ct.get_last_error())
  ok=True
 finally:
  if not api('EndUpdateResourceW',ct.c_int,ptr,ct.c_int)(h,not ok):raise ct.WinError(ct.get_last_error())
 assert resources(exe)=={**before,**changes}
 with exe.open('rb') as file:
  import mmap
  with mmap.mmap(file.fileno(),0,access=mmap.ACCESS_READ) as buf:
   assert not any(buf.find(b)!=-1 for k,b in before.items() if k[0]==3)
if __name__=='__main__':brand(Path(sys.argv[1]),Path(sys.argv[2]))
