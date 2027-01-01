/* SPDX-License-Identifier: GPL-3.0-only */
/* Local, read-only hardware and ComfyUI check for Roxy. No command lines/paths leave this process. */
#define COBJMACROS
#undef _WIN32_WINNT
#define _WIN32_WINNT 0x0a00
#define UNICODE
#include <windows.h>
#include <dxgi.h>
#include <wbemidl.h>
#include <stdio.h>
#include <wchar.h>
#include <wctype.h>
static const GUID locator={0x4590f811,0x1d3a,0x11d0,{0x89,0x1f,0,0xaa,0,0x4b,0x2e,0x24}};
static const GUID ilocator={0xdc12a687,0x737f,0x11cf,{0x88,0x4d,0,0xaa,0,0x4b,0x2e,0x24}};
static const GUID factory={0x7b7166ec,0x21c7,0x44ae,{0xb2,0x1a,0xc9,0xae,0x32,0x1a,0xe3,0x69}};
static void adapters(void){
 IDXGIFactory *fac=NULL;int first=1;
 if(FAILED(CreateDXGIFactory(&factory,(void**)&fac)))return;
 for(UINT i=0;i<32;i++){
  IDXGIAdapter *a=NULL;
  if(FAILED(IDXGIFactory_EnumAdapters(fac,i,&a)))break;
  DXGI_ADAPTER_DESC d;
  if(SUCCEEDED(IDXGIAdapter_GetDesc(a,&d))&&d.VendorId!=0x1414){
   printf("%s{\"id\":%u,\"vendor\":%u,\"memory\":%llu,\"name\":\"",first?"":",",i,d.VendorId,(unsigned long long)(d.DedicatedVideoMemory>>20));
   first=0;
   for(int j=0;j<128&&d.Description[j];j++)printf("\\u%04x",(unsigned)d.Description[j]);
   printf("\"}");
  }
  IDXGIAdapter_Release(a);
 }
 IDXGIFactory_Release(fac);
}
#include "process-match.h"
static const wchar_t *get(IWbemClassObject *o,LPCWSTR name,VARIANT *v){
 VariantInit(v);
 if(SUCCEEDED(IWbemClassObject_Get(o,name,0,v,NULL,NULL))&&v->vt==VT_BSTR&&v->bstrVal){
  for(wchar_t *q=v->bstrVal;*q;q++)*q=towlower(*q);
  return v->bstrVal;
 }
 return L"";
}
static int running(void){
 IWbemLocator *l=NULL;IWbemServices *svc=NULL;IEnumWbemClassObject *it=NULL;int result=-1;
 if(FAILED(CoInitializeEx(NULL,COINIT_MULTITHREADED)))return -1;
 BSTR ns=SysAllocString(L"ROOT\\CIMV2"),lang=SysAllocString(L"WQL");
 BSTR query=SysAllocString(L"SELECT Name,CommandLine,ExecutablePath FROM Win32_Process WHERE Name LIKE 'python%' OR Name LIKE 'comfy%' OR Name='uv.exe' OR Name='py.exe'");
 if(FAILED(CoInitializeSecurity(NULL,-1,NULL,NULL,RPC_C_AUTHN_LEVEL_DEFAULT,RPC_C_IMP_LEVEL_IMPERSONATE,NULL,EOAC_NONE,NULL)))goto cleanup;
 if(FAILED(CoCreateInstance(&locator,NULL,CLSCTX_INPROC_SERVER,&ilocator,(void**)&l)))goto cleanup;
 if(FAILED(IWbemLocator_ConnectServer(l,ns,NULL,NULL,NULL,0,NULL,NULL,&svc)))goto cleanup;
 if(FAILED(CoSetProxyBlanket((IUnknown*)svc,RPC_C_AUTHN_WINNT,RPC_C_AUTHZ_NONE,NULL,RPC_C_AUTHN_LEVEL_CALL,RPC_C_IMP_LEVEL_IMPERSONATE,NULL,EOAC_NONE)))goto cleanup;
 if(FAILED(IWbemServices_ExecQuery(svc,lang,query,WBEM_FLAG_FORWARD_ONLY|WBEM_FLAG_RETURN_IMMEDIATELY,NULL,&it)))goto cleanup;
 result=0;
 for(;;){
  IWbemClassObject *o=NULL;ULONG n=0;
  HRESULT hr=IEnumWbemClassObject_Next(it,1250,1,&o,&n);
  if(FAILED(hr)||hr==WBEM_S_TIMEDOUT){result=-1;break;}
  if(!n)break;
  VARIANT name,cmd,path;
  int r=processMatch(get(o,L"Name",&name),get(o,L"CommandLine",&cmd),get(o,L"ExecutablePath",&path));
  VariantClear(&name);VariantClear(&cmd);VariantClear(&path);
  IWbemClassObject_Release(o);
  if(r==1){result=1;break;}
  if(r==2)result=2;
  else if(r<0&&result==0)result=-1;
 }
cleanup:
 if(it)IEnumWbemClassObject_Release(it);
 if(svc)IWbemServices_Release(svc);
 if(l)IWbemLocator_Release(l);
 SysFreeString(query);SysFreeString(lang);SysFreeString(ns);
 CoUninitialize();return result;
}
int main(int argc,char **argv){
 printf("{\"adapters\":[");
 if(argc<2||strcmp(argv[1],"watch"))adapters();
 printf("],\"state\":%d}\n",argc>1&&!strcmp(argv[1],"graphics")?0:running());
 return 0;
}
