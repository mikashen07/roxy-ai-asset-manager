/* SPDX-License-Identifier: GPL-3.0-only */
/* Strings supplied by the Windows collector are lowercase. 2 indicates ambiguous main.py. */
static int processMatch(const wchar_t *name,const wchar_t *cmd,const wchar_t *path){
 if(wcsstr(name,L"comfyui")||wcsstr(name,L"comfy ui")||wcsstr(name,L"comfy-ui")||wcsstr(name,L"comfy-desktop")||wcsstr(name,L"comfy desktop")||!wcscmp(name,L"comfy.exe"))return 1;
 if(wcsncmp(name,L"python",6)&&wcscmp(name,L"uv.exe")&&wcscmp(name,L"py.exe"))return 0;
 if(wcsstr(cmd,L"--windows-standalone-build")||wcsstr(cmd,L"-m comfyui")||wcsstr(cmd,L"-m comfy_cli"))return 1;
 const wchar_t *s=wcsstr(cmd,L"main.py");
 if(s&&(wcsstr(cmd,L"comfyui")||wcsstr(path,L"comfyui")||wcsstr(path,L"comfy-desktop")||wcsstr(cmd,L"comfy-desktop")||wcsstr(cmd,L"--port 8188")))return 1;
 if(s&&(s==cmd||s[-1]==L' '||s[-1]==L'"'||s[-1]==L'/'||s[-1]==L'\\')&&(!s[7]||s[7]==L' '||s[7]==L'"'))return 2;
 return !*cmd?-1:0;
}
