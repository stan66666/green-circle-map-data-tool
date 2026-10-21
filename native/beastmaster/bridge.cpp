#include "common.h"
#include <intrin.h>
#include <cstring>

using namespace bmsl;
namespace {
using Compile = DWORD (__fastcall*)(void*, void*, DWORD, DWORD);
using GetTls = void* (__fastcall*)(DWORD);
using RegisterNative = void (__fastcall*)(void*, const char*, const char*);
using FindNative = BYTE* (__thiscall*)(void*, const char*);
using NoArgNative = DWORD (__cdecl*)();
using UnitTypeNative = DWORD (__cdecl*)(DWORD);
using AbilityLevelNative = DWORD (__cdecl*)(DWORD, DWORD);

HMODULE selfModule{}; BYTE* game{}; Control* control{};
Compile originalCompile{}; BYTE* callSite{}; BYTE savedCall[5]{}, ownedCall[5]{}; void* registry{};
const VerifiedRuntime* runtime{}; const VerifiedMap* activeMap{};
volatile LONG installed{}, calls{};
HANDLE controllerProcess{};
bool liveHealthy() { return healthy(control, GetTickCount()) && controllerProcess && WaitForSingleObject(controllerProcess, 0) == WAIT_TIMEOUT; }
void fail(LONG code) {
    InterlockedExchange(&control->error, code); InterlockedExchange(&control->enabled, 0); InterlockedExchange(&control->phase, Fault);
    if (!installed) InterlockedExchange(&control->restoreDone, 1);
}

DWORD __cdecl guard(LONG site, LONG result) {
    if (!liveHealthy() || !activeMap || control->phase != ScriptPatched) return 0;
    auto tls = reinterpret_cast<GetTls>(game + runtime->functions[Tls]);
    if (tls(5) != registry) { fail(12); return 0; }
    auto getUnit = reinterpret_cast<NoArgNative>(game + runtime->functions[TriggerUnit]);
    auto getAbility = reinterpret_cast<NoArgNative>(game + runtime->functions[SpellAbility]);
    auto getTarget = reinterpret_cast<NoArgNative>(game + runtime->functions[SpellTarget]);
    auto getType = reinterpret_cast<UnitTypeNative>(game + runtime->functions[UnitType]);
    DWORD unit = getUnit(); DWORD target = getTarget();
    if (!unit || !validScope(site, result, getType(unit), getAbility(), target, *activeMap)) return 0;
    if (site < 0) {
        auto level = reinterpret_cast<AbilityLevelNative>(game + runtime->functions[AbilityLevel]);
        InterlockedIncrement(&control->applyChecks);
        if (result != static_cast<LONG>(activeMap->alchemyIndex) || !level(target, activeMap->alchemy)) { InterlockedIncrement(&control->applyFailures); fail(13); }
        return 0;
    }
    InterlockedIncrement(site == 1 ? &control->primaryHits : &control->secondaryHits);
    InterlockedExchange(&control->lastSite, site);
    InterlockedExchange(&control->lastOriginal, result);
    InterlockedExchange(&control->lastFinal, activeMap->alchemyIndex);
    if (result == static_cast<LONG>(activeMap->auxiliaryIndex)) InterlockedIncrement(&control->seventhPreserved);
    return 1;
}

bool registerGuard() {
    auto tls = reinterpret_cast<GetTls>(game + runtime->functions[Tls]);
    registry = tls(5);
    if (!readable(registry, 0x50)) return false;
    auto find = reinterpret_cast<FindNative>(game + runtime->functions[Find]);
    BYTE* existing = find(static_cast<BYTE*>(registry) + 0x18, "BMSLGuardV1");
    if (existing) return readable(existing, 0x3c) && *reinterpret_cast<void**>(existing + 0x1c) == reinterpret_cast<void*>(&guard);
    auto add = reinterpret_cast<RegisterNative>(game + runtime->functions[Register]);
    add(reinterpret_cast<void*>(&guard), "BMSLGuardV1", "(II)B");
    BYTE* record = find(static_cast<BYTE*>(registry) + 0x18, "BMSLGuardV1");
    if (!readable(record, 0x3c)) return false;
    return *reinterpret_cast<void**>(record + 0x1c) == reinterpret_cast<void*>(&guard) &&
           *reinterpret_cast<DWORD*>(record + 0x20) == 2 && *reinterpret_cast<DWORD*>(record + 0x38) == runtime->boolReturnType;
}

bool loadPayload(const VerifiedMap& map, std::string& payload) {
    std::wstring path=parentDirectory(modulePath(selfModule))+L"\\"+map.payloadFile;
    HANDLE file=CreateFileW(path.c_str(),GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,0,nullptr);
    if(file==INVALID_HANDLE_VALUE) return false;
    DWORD size=GetFileSize(file,nullptr),read{};
    if(!size || size>65536) { CloseHandle(file);return false; }
    payload.resize(size); bool ok=ReadFile(file,payload.data(),size,&read,nullptr) && read==size;
    CloseHandle(file);return ok && hashBytes(payload.data(),size)==map.payloadHash;
}

// This replacement is called only from the verified Game.dll map compilation site.
// The compiler consumes (filename, NUL-terminated source) pairs synchronously.
DWORD __fastcall interceptedCompile(void* inputs, void* callback, DWORD flags, DWORD userData) {
    InterlockedIncrement(&calls);
    std::string modified;
    void* copied[9]{};
    bool patched=false;
    try {
        if (liveHealthy() && _ReturnAddress()==callSite+5 && readable(inputs,sizeof(copied))) {
            memcpy(copied,inputs,sizeof(copied));
            const char* source=static_cast<const char*>(copied[5]);
            const char* name=static_cast<const char*>(copied[4]);
            const VerifiedMap* selected{};
            bool mapName=readable(name,10) && (!_stricmp(name,"war3map.j") || (readable(name,18) && !_stricmp(name,"scripts\\war3map.j")));
            if(mapName) {
                InterlockedIncrement(&control->compilerHits);
                // Match the known length and terminator before hashing; unknown maps fail closed.
                for(const auto& map:MapProfiles) if(readable(source,map.scriptLength+1) &&
                    source[map.scriptLength]==0 && !memchr(source,0,map.scriptLength) &&
                    hashBytes(source,map.scriptLength)==map.scriptHash) {
                    if(selected) { selected=nullptr;break; } selected=&map;
                }
                if(!selected) fail(3);
                else {
                    std::string original(source,selected->scriptLength),payload;
                    const std::string begin=std::string("function ")+selected->functionName+" takes nothing returns nothing";
                    size_t at=original.find(begin),globals=original.find("endglobals");
                    if(!loadPayload(*selected,payload)) fail(2);
                    else if(at==std::string::npos || globals==std::string::npos ||
                        at+selected->originalFunctionLength>original.size() ||
                        hashBytes(original.data()+at,selected->originalFunctionLength)!=selected->originalFunctionHash ||
                        original.find(begin,at+1)!=std::string::npos) fail(5);
                    else if(!registerGuard()) fail(6);
                    else {
                        modified=original; modified.replace(at,selected->originalFunctionLength,payload);
                        const char* newline=original.find("\r\n")!=std::string::npos?"\r\n":"\n";
                        modified.insert(globals+strlen("endglobals"),std::string(newline)+
                            "native BMSLGuardV1 takes integer site, integer result returns boolean");
                        if(liveHealthy()) {
                            copied[5]=modified.data();activeMap=selected;
                            InterlockedExchange(&control->mapIndex,static_cast<LONG>(selected-MapProfiles));
                            InterlockedExchange(&control->frozen,1);patched=true;
                        }
                    }
                }
            }
        }
    } catch (...) { if(control) fail(14);patched=false; }
    // Original source allocation and caller cleanup stay untouched. The copied descriptor
    // and replacement string remain alive until the original synchronous compiler returns.
    DWORD result=originalCompile(patched?copied:inputs,callback,flags,userData);
    if(patched) {
        if(result && liveHealthy()) InterlockedExchange(&control->phase,ScriptPatched);
        else if(!result) fail(15);
    }
    InterlockedDecrement(&calls);return result;
}

bool verifyImage() {
    HMODULE storm=GetModuleHandleW(L"Storm.dll");
    if(!storm || !readable(game,sizeof(IMAGE_DOS_HEADER))) return false;
    auto gameHash=hashFile(modulePath(reinterpret_cast<HMODULE>(game))), warcraftHash=hashFile(modulePath()), stormHash=hashFile(modulePath(storm));
    for(const auto& candidate:RuntimeProfiles) if(gameHash==candidate.gameHash && warcraftHash==candidate.warcraftHash && stormHash==candidate.stormHash) runtime=&candidate;
    if(!runtime) return false;
    for(unsigned long module=0;module<2;module++) {
        BYTE* image=module?reinterpret_cast<BYTE*>(storm):game;
        auto dos=reinterpret_cast<IMAGE_DOS_HEADER*>(image);
        if(dos->e_magic!=IMAGE_DOS_SIGNATURE || dos->e_lfanew<0 || !readable(image+dos->e_lfanew,sizeof(IMAGE_NT_HEADERS32))) return false;
        auto nt=reinterpret_cast<IMAGE_NT_HEADERS32*>(image+dos->e_lfanew);
        DWORD size=module?runtime->stormImageSize:runtime->imageSize;
        DWORD base=module?runtime->stormImageBase:runtime->imageBase;
        if(nt->Signature!=IMAGE_NT_SIGNATURE || nt->FileHeader.Machine!=IMAGE_FILE_MACHINE_I386 || nt->OptionalHeader.SizeOfImage!=size) return false;
        DWORD delta=reinterpret_cast<DWORD>(image)-base;
        for(DWORD index=0;index<runtime->signatureCount;index++) {
            const auto& signature=runtime->signatures[index]; if(signature.module!=module) continue;
            if(signature.rva>size || signature.length>size-signature.rva || !readable(image+signature.rva,signature.length)) return false;
            std::vector<BYTE> expected(signature.bytes,signature.bytes+signature.length);
            for(DWORD i=0;i<signature.relocationCount;i++) {
                DWORD offset=signature.relocations[i],value{}; if(offset+4>expected.size()) return false;
                memcpy(&value,expected.data()+offset,4);value+=delta;memcpy(expected.data()+offset,&value,4);
            }
            if(memcmp(image+signature.rva,expected.data(),expected.size())) {
                control->failedModule=module; control->failedRva=signature.rva;
                strcpy_s(control->failedSymbol,signature.name);
                return false;
            }
        }
    }

    if(!runtime->compilerCall || !runtime->compilerEntry) return false;
    callSite=game+runtime->compilerCall;
    if(!readable(callSite,5) || callSite[0]!=0xe8) return false;
    LONG relative{};memcpy(&relative,callSite+1,4);
    if(callSite+5+relative!=game+runtime->compilerEntry) return false;
    memcpy(savedCall,callSite,5);memcpy(ownedCall,savedCall,5);
    relative=static_cast<LONG>(reinterpret_cast<BYTE*>(&interceptedCompile)-(callSite+5));
    memcpy(ownedCall+1,&relative,4);
    originalCompile=reinterpret_cast<Compile>(game+runtime->compilerEntry);
    InterlockedExchange(&control->runtimeIndex,static_cast<LONG>(runtime-RuntimeProfiles));return true;
}

// Five-byte call replacement requires a quiescent instruction stream. No allocations
// or game calls occur while peers are suspended. Refuse any unobservable thread/IP.
bool exchangeCall(const BYTE* expected,const BYTE* replacement) {
    const char* failed="";DWORD winError=0;
    HANDLE threads[1024]{};DWORD ids[1024]{};DWORD count=0,suspended=0;
    HANDLE snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD,0);
    if(snapshot==INVALID_HANDLE_VALUE) {strcpy_s(control->failedSymbol,"THREAD_SNAPSHOT_FAILED");control->failedRva=runtime->compilerCall;return false;}
    THREADENTRY32 entry{};entry.dwSize=sizeof(entry);bool ready=Thread32First(snapshot,&entry)!=FALSE;
    if(ready) do {
        if(entry.th32OwnerProcessID!=GetCurrentProcessId() || entry.th32ThreadID==GetCurrentThreadId()) continue;
        if(count==1024) {failed="THREAD_LIMIT";ready=false;break;}
        HANDLE thread=OpenThread(THREAD_SUSPEND_RESUME|THREAD_GET_CONTEXT|SYNCHRONIZE,FALSE,entry.th32ThreadID);
        if(!thread) {failed="THREAD_OPEN_FAILED";winError=GetLastError();ready=false;break;}
        threads[count]=thread;ids[count++]=entry.th32ThreadID;
    } while(Thread32Next(snapshot,&entry));
    CloseHandle(snapshot);
    DWORD old{};bool changed=false;
    if(ready && VirtualProtect(callSite,5,PAGE_EXECUTE_READWRITE,&old)) {
        for(;suspended<count;suspended++) {
            if(SuspendThread(threads[suspended])==MAXDWORD) {failed="THREAD_SUSPEND_FAILED";winError=GetLastError();ready=false;break;}
        }
        for(DWORD i=0;ready && i<suspended;i++) {
            CONTEXT context{};context.ContextFlags=CONTEXT_CONTROL;
            if(!GetThreadContext(threads[i],&context)) {failed="THREAD_CONTEXT_FAILED";winError=GetLastError();ready=false;}
            else if(context.Eip>=reinterpret_cast<DWORD>(callSite) && context.Eip<reinterpret_cast<DWORD>(callSite+5)) {failed="THREAD_IP_BUSY";ready=false;}
        }
        snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD,0);
        if(snapshot==INVALID_HANDLE_VALUE) {failed="THREAD_RECHECK_FAILED";winError=GetLastError();ready=false;}
        else {
            entry.dwSize=sizeof(entry);if(!Thread32First(snapshot,&entry)) ready=false;
            else do {
                if(entry.th32OwnerProcessID!=GetCurrentProcessId() || entry.th32ThreadID==GetCurrentThreadId()) continue;
                bool known=false;for(DWORD i=0;i<count;i++) if(ids[i]==entry.th32ThreadID) known=true;
                if(!known) {failed="THREAD_SET_CHANGED";ready=false;}
            } while(Thread32Next(snapshot,&entry));
            CloseHandle(snapshot);
        }
        if(ready && memcmp(callSite,expected,5)) {failed="CALL_OWNERSHIP_CHANGED";ready=false;}
        if(ready) {
            memcpy(callSite,replacement,5);changed=FlushInstructionCache(GetCurrentProcess(),callSite,5)!=FALSE;
            if(!changed) {failed="CALL_ICACHE_FAILED";winError=GetLastError();memcpy(callSite,expected,5);FlushInstructionCache(GetCurrentProcess(),callSite,5);}
        }
        DWORD ignored{};
        if(!VirtualProtect(callSite,5,old,&ignored)) {
            failed="CALL_PROTECTION_RESTORE_FAILED";winError=GetLastError();
            if(changed) {memcpy(callSite,expected,5);FlushInstructionCache(GetCurrentProcess(),callSite,5);changed=false;}
            VirtualProtect(callSite,5,old,&ignored);
        }
        while(suspended) ResumeThread(threads[--suspended]);
    } else if(ready) {failed="CALL_PROTECT_FAILED";winError=GetLastError();}
    for(DWORD i=0;i<count;i++) CloseHandle(threads[i]);
    if(!changed) {sprintf_s(control->failedSymbol,"%s:%lu",failed[0]?failed:"THREAD_ENUMERATION_FAILED",winError);control->failedRva=runtime->compilerCall;}
    return changed;
}

// A startup thread race is transient; every attempt still performs the entire
// suspension/IP/ownership/protection check and resumes all peers before waiting.
bool exchangeCallWhenStable(const BYTE* expected, const BYTE* replacement, bool installing) {
    for (DWORD attempt = 0; attempt < 20; ++attempt) {
        if (installing && !liveHealthy()) return false;
        if (exchangeCall(expected, replacement)) {
            control->failedSymbol[0] = 0; control->failedRva = 0; return true;
        }
        if (strcmp(control->failedSymbol, "THREAD_SET_CHANGED:0") &&
            strcmp(control->failedSymbol, "THREAD_IP_BUSY:0")) return false;
        if (attempt != 19) Sleep(100);
    }
    return false;
}
DWORD workerImplementation() {
    HANDLE mapping = OpenFileMappingW(FILE_MAP_ALL_ACCESS, FALSE, mappingName(GetCurrentProcessId()).c_str());
    if (!mapping) return 0;
    control = static_cast<Control*>(MapViewOfFile(mapping, FILE_MAP_ALL_ACCESS, 0, 0, sizeof(Control)));
    if (!control || control->magic != Magic || control->schema != 2) return 0;
    controllerProcess = OpenProcess(SYNCHRONIZE, FALSE, control->controllerPid);
    game = reinterpret_cast<BYTE*>(GetModuleHandleW(L"Game.dll"));
    if (!game || !liveHealthy() || !verifyImage()) { fail(1); return 0; }
    InterlockedExchange(&installed, 1);
    if (!exchangeCallWhenStable(savedCall, ownedCall, true)) {
        InterlockedExchange(&installed, 0); fail(8); return 0;
    }
    InterlockedExchange(&control->phase, Installed);
    while (liveHealthy()) Sleep(100);
    InterlockedExchange(&control->enabled, 0);
    if (installed && !exchangeCallWhenStable(ownedCall, savedCall, false)) {
        InterlockedExchange(&control->phase, RestoreConflict); InterlockedExchange(&control->error, 9);
    } else {
        while (InterlockedCompareExchange(&calls, 0, 0)) Sleep(10);
        InterlockedExchange(&control->restoreDone, 1);
        if (control->phase != Fault) InterlockedExchange(&control->phase, Restored);
    }
    // Keep the tiny disabled getter resident: compiled JASS may still reference it.
    // Its flag is OFF, the call and page protection are restored. No unsafe FreeLibrary.
    return 0;
}
DWORD WINAPI worker(void*) {
    try { return workerImplementation(); }
    catch (...) { if (control) fail(14); return 0; }
}
}

BOOL WINAPI DllMain(HINSTANCE module, DWORD reason, void*) {
    if (reason == DLL_PROCESS_ATTACH) {
        selfModule = module; DisableThreadLibraryCalls(module);
        HANDLE thread = CreateThread(nullptr, 0, worker, nullptr, 0, nullptr);
        if (!thread) return FALSE;
        CloseHandle(thread);
    }
    return TRUE;
}
