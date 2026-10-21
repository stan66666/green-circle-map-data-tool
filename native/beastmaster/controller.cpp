#include "common.h"
#include <cstring>
#include <cassert>
#include <process.h>

using namespace bmsl;
namespace {
volatile LONG stopped{};
// Enable only this controller's existing Windows debug privilege; restore its prior state.
class ScopedDebugPrivilege {
    HANDLE token_{};
    TOKEN_PRIVILEGES previous_{};
    bool changed_{};
public:
    DWORD error{};
    explicit ScopedDebugPrivilege(bool enable) {
        if (!enable) return;
        if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_ADJUST_PRIVILEGES, &token_)) {
            error = GetLastError(); return;
        }
        TOKEN_PRIVILEGES requested{}; requested.PrivilegeCount = 1;
        if (!LookupPrivilegeValueW(nullptr, SE_DEBUG_NAME, &requested.Privileges[0].Luid)) {
            error = GetLastError(); return;
        }
        requested.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
        DWORD length{}; SetLastError(ERROR_SUCCESS);
        if (!AdjustTokenPrivileges(token_, FALSE, &requested, sizeof(previous_), &previous_, &length)) {
            error = GetLastError(); return;
        }
        error = GetLastError();
        changed_ = previous_.PrivilegeCount != 0;
    }
    ~ScopedDebugPrivilege() {
        if (changed_) {
            SetLastError(ERROR_SUCCESS);
            if (!AdjustTokenPrivileges(token_, FALSE, &previous_, 0, nullptr, nullptr) || GetLastError() != ERROR_SUCCESS)
                fprintf(stderr, "DEBUG_PRIVILEGE_RESTORE_FAILED:%lu\n", GetLastError());
        }
        if (token_) CloseHandle(token_);
    }
    ScopedDebugPrivilege(const ScopedDebugPrivilege&) = delete;
    ScopedDebugPrivilege& operator=(const ScopedDebugPrivilege&) = delete;
};
int debugPrivilegeState() {
    HANDLE token{}; LUID wanted{};
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return -1;
    if (!LookupPrivilegeValueW(nullptr, SE_DEBUG_NAME, &wanted)) { CloseHandle(token); return -1; }
    DWORD size{}; GetTokenInformation(token, TokenPrivileges, nullptr, 0, &size);
    std::vector<BYTE> bytes(size);
    if (!size || !GetTokenInformation(token, TokenPrivileges, bytes.data(), size, &size)) { CloseHandle(token); return -1; }
    auto privileges = reinterpret_cast<TOKEN_PRIVILEGES*>(bytes.data()); int result = -2;
    for (DWORD i = 0; i < privileges->PrivilegeCount; ++i) {
        const auto& entry = privileges->Privileges[i];
        if (entry.Luid.LowPart == wanted.LowPart && entry.Luid.HighPart == wanted.HighPart)
            result = (entry.Attributes & SE_PRIVILEGE_ENABLED) ? 1 : 0;
    }
    CloseHandle(token); return result;
}
int testDebugPrivilege() {
    int before = debugPrivilegeState(), during{}; DWORD error{};
    { ScopedDebugPrivilege permission(true); error = permission.error; during = debugPrivilegeState(); }
    int after = debugPrivilegeState();
    bool pass = error == ERROR_SUCCESS && before >= 0 && during == 1 && after == before;
    printf("{\"state\":\"%s\",\"before\":%d,\"during\":%d,\"after\":%d,\"win32Error\":%lu}\n",
        pass ? "DEBUG_PRIVILEGE_TEST_PASS" : "DEBUG_PRIVILEGE_TEST_FAIL", before, during, after, error);
    return pass ? 0 : 5;
}

void emit(const char* state, DWORD pid = 0, const Control* c = nullptr) {
    const DWORD outputPid = pid == UnknownProcess ? 0 : pid;
    printf("{\"state\":\"%s\",\"pid\":%lu,\"frozen\":%s,\"restored\":%s,\"error\":%ld,\"primaryHits\":%ld,\"secondaryHits\":%ld,\"applyChecks\":%ld,\"applyFailures\":%ld,\"lastSite\":%ld,\"lastOriginal\":%ld,\"lastFinal\":%ld,\"seventhPreserved\":%ld,\"runtimeIndex\":%ld,\"mapIndex\":%ld,\"failedSymbol\":\"%s\",\"failedRva\":%lu,\"detectionCheck\":\"%s\",\"win32Error\":%lu,\"candidatePid\":%lu}\n",
        state, outputPid, pid ? "true" : "false", c && c->restoreDone ? "true" : "false", c ? c->error : 0, c ? c->primaryHits : 0,
        c ? c->secondaryHits : 0, c ? c->applyChecks : 0, c ? c->applyFailures : 0,
        c ? c->lastSite : 0, c ? c->lastOriginal : 0, c ? c->lastFinal : 0, c ? c->seventhPreserved : 0, c ? c->runtimeIndex : -1, c ? c->mapIndex : -1,
        c ? c->failedSymbol : "",c ? c->failedRva : 0, pid==UnknownProcess?processDetectionDiagnostic.check:"",pid==UnknownProcess?processDetectionDiagnostic.winError:0,pid==UnknownProcess?processDetectionDiagnostic.candidatePid:0);
    fflush(stdout);
}
unsigned __stdcall inputReader(void*) {
    char line[64]{};
    while (fgets(line, sizeof(line), stdin)) if (!strncmp(line, "STOP", 4)) break;
    InterlockedExchange(&stopped, 1); return 0;
}
BOOL WINAPI consoleExit(DWORD) { InterlockedExchange(&stopped, 1); return TRUE; }
HMODULE remoteModule(DWORD pid, const wchar_t* name, std::wstring* path = nullptr) {
    if (!pid || pid == UnknownProcess) { SetLastError(ERROR_INVALID_PARAMETER); return nullptr; }
    HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
    if (snapshot == INVALID_HANDLE_VALUE) return nullptr;
    MODULEENTRY32W entry{}; entry.dwSize = sizeof(entry); HMODULE result{};
    if (Module32FirstW(snapshot, &entry)) do {
        if (!_wcsicmp(entry.szModule, name)) { result = entry.hModule; if (path) *path = entry.szExePath; break; }
    } while (Module32NextW(snapshot, &entry));
    CloseHandle(snapshot); return result;
}
bool bridgeFailure(const char* check, DWORD pid, DWORD error) {
    printf("{\"state\":\"BRIDGE_FAILED\",\"pid\":%lu,\"bridgeCheck\":\"%s\",\"win32Error\":%lu}\n",pid,check,error);
    fflush(stdout); return false;
}
bool injectBridge(HANDLE process, DWORD pid, bool& mayRun) {
    HMODULE kernel = GetModuleHandleW(L"kernel32.dll");
    if (!kernel) return bridgeFailure("LOCAL_KERNEL_MODULE",pid,GetLastError());
    void* load = reinterpret_cast<void*>(GetProcAddress(kernel, "LoadLibraryW"));
    if (!load) return bridgeFailure("LOCAL_LOAD_LIBRARY",pid,GetLastError());
    MEMORY_BASIC_INFORMATION info{};
    if (!VirtualQuery(load, &info, sizeof(info))) return bridgeFailure("LOCAL_LOADER_REGION",pid,GetLastError());
    HMODULE owner = reinterpret_cast<HMODULE>(info.AllocationBase);
    std::wstring ownerPath = modulePath(owner);
    std::wstring basename = ownerPath.substr(ownerPath.find_last_of(L"\\/") + 1);
    // Do not resolve or follow an unknown replacement for the system loader.
    if (info.Type != MEM_IMAGE || ( _wcsicmp(basename.c_str(),L"kernel32.dll") && _wcsicmp(basename.c_str(),L"KernelBase.dll")))
        return bridgeFailure("UNSUPPORTED_LOADER_ORIGIN",pid,ERROR_INVALID_ADDRESS);
    HMODULE remoteOwner = remoteModule(pid, basename.c_str());
    if (!remoteOwner) return bridgeFailure("REMOTE_SYSTEM_LOADER_MODULE",pid,GetLastError());
    DWORD offset = reinterpret_cast<DWORD>(load) - reinterpret_cast<DWORD>(owner);
    auto entry = reinterpret_cast<LPTHREAD_START_ROUTINE>(reinterpret_cast<DWORD>(remoteOwner) + offset);
    std::wstring dll = parentDirectory(modulePath()) + L"\\beastmaster-bridge.dll";
    SIZE_T size = (dll.size() + 1) * sizeof(wchar_t);
    void* memory = VirtualAllocEx(process, nullptr, size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!memory) return bridgeFailure("ALLOCATE_DLL_PATH",pid,GetLastError());
    SIZE_T written{};
    if (!WriteProcessMemory(process, memory, dll.c_str(), size, &written) || written != size) {
        DWORD error=GetLastError(); VirtualFreeEx(process, memory, 0, MEM_RELEASE);
        return bridgeFailure("WRITE_DLL_PATH",pid,error);
    }
    HANDLE thread = CreateRemoteThread(process, nullptr, 0, entry, memory, 0, nullptr);
    if (!thread) { DWORD error=GetLastError();VirtualFreeEx(process, memory, 0, MEM_RELEASE);return bridgeFailure("START_DLL_LOADER",pid,error); }
    mayRun=true;
    DWORD wait = WaitForSingleObject(thread, 10000), result{};bool exited=false;
    if(wait==WAIT_OBJECT_0) exited=GetExitCodeThread(thread,&result)!=FALSE;
    DWORD error=GetLastError();
    if (wait == WAIT_OBJECT_0) VirtualFreeEx(process, memory, 0, MEM_RELEASE);
    CloseHandle(thread);
    if(wait!=WAIT_OBJECT_0) return bridgeFailure("WAIT_DLL_LOADER",pid,wait==WAIT_TIMEOUT?WAIT_TIMEOUT:error);
    if(!exited) return bridgeFailure("DLL_LOADER_EXIT_STATUS",pid,error);
    if(!result) return bridgeFailure("DLL_LOAD_RETURNED_NULL",pid,0);
    return true;
}
// Read-only live validation uses exactly the signatures that installation checks.
int verifyLive(DWORD pid, bool details=false) {
    std::wstring gamePath,stormPath,warcraftPath;
    auto game=remoteModule(pid,L"Game.dll",&gamePath),storm=remoteModule(pid,L"Storm.dll",&stormPath);
    remoteModule(pid,L"War3.exe",&warcraftPath);
    if(!game || !storm || warcraftPath.empty()) {emit("WAITING_FOR_MODULE",pid);return 7;}
    const VerifiedRuntime* selected{};
    for(const auto& p:RuntimeProfiles) if(hashFile(gamePath)==p.gameHash && hashFile(stormPath)==p.stormHash && hashFile(warcraftPath)==p.warcraftHash) selected=&p;
    if(!game || !storm || !selected) { printf("{\"state\":\"LIVE_INTERFACE_FAIL\",\"reason\":\"MODULE_ENUMERATION_OR_IDENTITY\",\"win32Error\":%lu}\n",GetLastError());return 5; }
    HANDLE process=OpenProcess(PROCESS_VM_READ|PROCESS_QUERY_INFORMATION,FALSE,pid);
    if(!process) { printf("{\"state\":\"LIVE_INTERFACE_FAIL\",\"reason\":\"READ_PERMISSION\",\"win32Error\":%lu}\n",GetLastError());return 5; }
    for(DWORD index=0;index<selected->signatureCount;index++) {
        const auto& sig=selected->signatures[index];
        DWORD base=reinterpret_cast<DWORD>(sig.module?storm:game),preferred=sig.module?selected->stormImageBase:selected->imageBase;
        std::vector<BYTE> expected(sig.bytes,sig.bytes+sig.length),actual(sig.length);SIZE_T read{};
        for(DWORD i=0;i<sig.relocationCount;i++) {
            DWORD offset=sig.relocations[i],value{};memcpy(&value,expected.data()+offset,4);value+=base-preferred;memcpy(expected.data()+offset,&value,4);
        }
        if(!ReadProcessMemory(process,reinterpret_cast<void*>(base+sig.rva),actual.data(),actual.size(),&read) || read!=actual.size() || actual!=expected) {
            printf("{\"state\":\"LIVE_INTERFACE_FAIL\",\"reason\":\"%s\",\"function\":\"%s\",\"rva\":%lu}\n",read==actual.size()?"LOADED_SIGNATURE_CHANGED":"MODULE_READ_FAILED",sig.name,sig.rva);CloseHandle(process);return read==actual.size()?8:7;
        }
        if(details) printf("{\"state\":\"REQUIRED_RUNTIME_SYMBOL\",\"symbol\":\"%s\",\"module\":\"%s\",\"rva\":%lu,\"runtimeSignatureSha256\":\"%s\",\"result\":\"PASS\"}\n",sig.name,sig.module?"Storm.dll":"Game.dll",sig.rva,hashBytes(expected.data(),sig.length).c_str());
    }
    CloseHandle(process);
    bool match=selected->compilerCall && selected->compilerEntry;
    printf("{\"state\":\"%s\",\"profile\":\"%s\",\"signatures\":%lu,\"interceptLayer\":\"GAME_INTERNAL_PRECOMPILE\",\"reason\":\"%s\"}\n",match?"LIVE_INTERFACE_PASS":"LIVE_INTERFACE_FAIL",selected->name,selected->signatureCount,match?"":"UNVERIFIED_INTERNAL_BOUNDARY");
    return match?0:5;
}
bool anyWarcraftRunning() {
    HANDLE snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if(snapshot==INVALID_HANDLE_VALUE) return true;
    PROCESSENTRY32W entry{};entry.dwSize=sizeof(entry);bool found=!Process32FirstW(snapshot,&entry);
    if(!found) do { if(!_wcsicmp(entry.szExeFile,L"War3.exe")) {found=true;break;} } while(Process32NextW(snapshot,&entry));
    CloseHandle(snapshot);return found;
}
int selfTest() {
    int checks = 0;
    for (LONG site : {1L, 2L}) for (LONG result = 1; result <= 18; result++) {
        assert(validScope(site, result, 0x6e30364e, 0x41304d4e, 10)); checks++;
        assert(validScope(site, result, 0x6e303654, 0x41304d4e, 10)); checks++;
        assert(!validScope(site, result, 0x68303937, 0x41304d4e, 10)); checks++;
        assert(!validScope(site, result, 0x6e30364e, 0x41304e46, 10)); checks++;
    }
    assert(!validScope(3, 16, 0x6e30364e, 0x41304d4e, 10)); checks++;
    assert(!validScope(1, 0, 0x6e30364e, 0x41304d4e, 10)); checks++;
    assert(!validScope(1, 19, 0x6e30364e, 0x41304d4e, 10)); checks++;
    assert(!validScope(1, 16, 0x6e30364e, 0x41304d4e, 0)); checks++;
    Control c{}; c.magic = Magic; c.schema = 2; c.enabled = 1; c.heartbeat = 100;
    assert(healthy(&c, 101)); checks++;
    c.enabled = 0; assert(!healthy(&c, 101)); checks++;
    c.enabled = 1; c.shutdown = 1; assert(!healthy(&c, 101)); checks++;
    c.shutdown = 0; assert(!healthy(&c, 3101)); checks++;
    c.heartbeat = 0xfffffff0; assert(healthy(&c, 10)); checks++;
    assert(hashBytes("abc", 3) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"); checks++;
    assert(!isHexHash("not-a-config")); checks++;
    assert(isHexHash(RuntimeProfiles[0].gameHash)); checks++;
    // Pointer replacement/restoration preserves a concurrent owner's pointer.
    void* pointer = reinterpret_cast<void*>(1);
    assert(InterlockedCompareExchangePointer(&pointer, reinterpret_cast<void*>(2), reinterpret_cast<void*>(1)) == reinterpret_cast<void*>(1)); checks++;
    assert(InterlockedCompareExchangePointer(&pointer, reinterpret_cast<void*>(1), reinterpret_cast<void*>(2)) == reinterpret_cast<void*>(2)); checks++;
    pointer = reinterpret_cast<void*>(3);
    assert(InterlockedCompareExchangePointer(&pointer, reinterpret_cast<void*>(1), reinterpret_cast<void*>(2)) == reinterpret_cast<void*>(3)); checks++;
    assert(pointer == reinterpret_cast<void*>(3)); checks++;
    for(const auto& map:MapProfiles) for(LONG site:{1L,2L}) for(LONG result=1;result<=static_cast<LONG>(map.poolSize);result++) {
        assert(validScope(site,result,map.towers[0],map.capture,10,map));checks++;
        assert(validScope(site,result,map.towers[1],map.capture,10,map));checks++;
        assert(!validScope(site,result,0x68303937,map.capture,10,map));checks++;
        assert(!validScope(site,result,map.towers[0],0x41304e46,10,map));checks++;
    }
    BYTE* base=reinterpret_cast<BYTE*>(0x10000000);
    for(const auto& profile:RuntimeProfiles) {
        void* stack[1024]{};void* parent[2]{};void* caller[2]{};
        parent[1]=base+profile.mapReturns[0];caller[0]=parent;caller[1]=base+profile.jassReturns[0];
        if(profile.contextMode==2) { stack[profile.stackOffsets[0]/4]=caller[1];stack[profile.stackOffsets[1]/4]=parent[1]; }
        assert(validCallContext(profile,base,base+profile.fileReaderReturn,caller,stack));checks++;
        assert(!validCallContext(profile,base,base+profile.fileReaderReturn+1,caller,stack));checks++;
        if(profile.contextMode==2) stack[profile.stackOffsets[1]/4]=base+profile.mapReturns[0]+1;
        else parent[1]=base+profile.mapReturns[0]+1;
        assert(!validCallContext(profile,base,base+profile.fileReaderReturn,caller,stack));checks++;
        assert(!validCallContext(profile,base,base+profile.fileReaderReturn,nullptr,nullptr));checks++;
    }
    printf("{\"state\":\"SELF_TEST_PASS\",\"checks\":%d}\n", checks); return 0;
}
}

int wmain(int argc, wchar_t** argv) {
    if (argc == 2 && !wcscmp(argv[1], L"--debug-privilege-test")) return testDebugPrivilege();
    if (argc == 2 && !wcscmp(argv[1], L"--self-test")) return selfTest();
    if (argc == 3 && !wcscmp(argv[1], L"--verify-live")) return verifyLive(wcstoul(argv[2],nullptr,10));
    if (argc == 3 && !wcscmp(argv[1], L"--probe")) {
        DWORD pid = findWarcraft(argv[2]); emit(pid == UnknownProcess ? "PROBE_FAILED" : "PROBE", pid);
        return pid == UnknownProcess ? 5 : 0;
    }
    if (argc != 6 && argc != 7 && argc != 8) { emit("INVALID_ARGUMENTS"); return 2; }
    const bool cleanLocal=argc==8 && !wcscmp(argv[7],L"CLEAN_LOCAL_TEST");
    if(argc==8 && !cleanLocal) {emit("INVALID_ARGUMENTS");return 2;}
    std::wstring gameDirectory = argv[1], map = argv[2];
    bool enabled = !wcscmp(argv[3], L"1");
    DWORD parentPid = wcstoul(argv[4], nullptr, 10);
    std::string config;
    for (const wchar_t* p = argv[5]; *p; p++) { if (*p > 127) return 2; config.push_back(static_cast<char>(*p)); }
    if (!parentPid || !isHexHash(config) || (wcscmp(argv[3], L"0") && wcscmp(argv[3], L"1"))) { emit("INVALID_ARGUMENTS"); return 2; }
    if (!supportedFiles(gameDirectory, map, argc>=7?argv[6]:gameDirectory+L"\\Game.dll")) { emit("VERSION_MISMATCH"); return 3; }
    HANDLE parent = OpenProcess(SYNCHRONIZE, FALSE, parentPid);
    if (!parent) { emit("PARENT_UNAVAILABLE"); return 4; }
    ScopedDebugPrivilege debugPrivilege(enabled);
    if (debugPrivilege.error != ERROR_SUCCESS) {
        printf("{\"state\":\"UNAVAILABLE\",\"reason\":\"DEBUG_PRIVILEGE_UNAVAILABLE\",\"win32Error\":%lu}\n", debugPrivilege.error);
        CloseHandle(parent); return 4;
    }
    SetConsoleCtrlHandler(consoleExit, TRUE);
    uintptr_t input = _beginthreadex(nullptr, 0, inputReader, nullptr, 0, nullptr);
    if (input) CloseHandle(reinterpret_cast<HANDLE>(input));
    DWORD handledPid{}; HANDLE gameProcess{}, mapping{}, mutex{}; Control* c{}; LONG reportedCompilerHits{}; bool bridgeMayRun{};
    // Never attach to an already loaded simulation: configure before starting Warcraft.
    DWORD preexistingPid = findWarcraft(gameDirectory);
    DWORD cleanPid{}; HANDLE cleanProcess{};
    if(cleanLocal) {
        if(!enabled || anyWarcraftRunning()) {emit("CLEAN_LOCAL_TEST_REQUIRES_GAME_EXIT");CloseHandle(parent);return 6;}
        emit("WAITING_FOR_GAME");
        std::wstring executable=gameDirectory+L"\\War3.exe",command=L"\""+executable+L"\" -window";
        STARTUPINFOW startup{};startup.cb=sizeof(startup);PROCESS_INFORMATION process{};
        if(!CreateProcessW(executable.c_str(),command.data(),nullptr,nullptr,FALSE,0,nullptr,gameDirectory.c_str(),&startup,&process)) {emit("CLEAN_LOCAL_LAUNCH_FAILED");CloseHandle(parent);return 6;}
        cleanPid=process.dwProcessId;cleanProcess=process.hProcess;CloseHandle(process.hThread);preexistingPid=0;
    }
    while (!stopped && WaitForSingleObject(parent, 0) == WAIT_TIMEOUT) {
        // Once verified and attached, track that exact process object's lifetime.
        // Re-enumeration failures must not starve the existing bridge heartbeat.
        DWORD pid{};
        if (handledPid && gameProcess) {
            DWORD processState = WaitForSingleObject(gameProcess, 0);
            if (processState == WAIT_TIMEOUT) pid = handledPid;
            else if (processState != WAIT_OBJECT_0) { emit("GAME_DETECTION_FAILED", handledPid, c); break; }
        } else pid = findWarcraft(gameDirectory);
        if (pid == UnknownProcess) { emit("GAME_DETECTION_FAILED", pid); Sleep(500); continue; }
        if (preexistingPid && pid == preexistingPid) {
            emit(enabled ? "GAME_ALREADY_RUNNING" : "GAME_RUNNING_OFF", pid); Sleep(500); continue;
        }
        preexistingPid = 0;
        if(cleanLocal && pid && pid!=cleanPid) {emit("CLEAN_LOCAL_TARGET_MISMATCH",pid);break;}
        if (!pid) {
            if(cleanLocal && cleanProcess && WaitForSingleObject(cleanProcess,0)==WAIT_OBJECT_0) {emit("CLEAN_LOCAL_GAME_EXITED",cleanPid);break;}
            if (c) UnmapViewOfFile(c); c = nullptr;
            if (mapping) CloseHandle(mapping); mapping = nullptr;
            if (mutex) { ReleaseMutex(mutex); CloseHandle(mutex); } mutex = nullptr;
            if (gameProcess) CloseHandle(gameProcess); gameProcess = nullptr; handledPid = 0;
            emit("WAITING_FOR_GAME"); Sleep(500); continue;
        }
        if (!enabled) { emit("GAME_RUNNING_OFF", pid); Sleep(500); continue; }
        if (!handledPid) {
            emit("GAME_FOUND",pid);
            std::wstring dllPath,stormPath,exePath;
            HMODULE module = remoteModule(pid, L"Game.dll", &dllPath);
            HMODULE storm=remoteModule(pid,L"Storm.dll",&stormPath);
            remoteModule(pid,L"War3.exe",&exePath);
            if (!module || !storm) { emit("WAITING_FOR_MODULE", pid); Sleep(100); continue; }
            bool compatible=false; auto gameHash=hashFile(dllPath),stormHash=hashFile(stormPath),exeHash=hashFile(exePath);
            for(const auto& profile:RuntimeProfiles) if(gameHash==profile.gameHash && stormHash==profile.stormHash && exeHash==profile.warcraftHash) compatible=true;
            if(!compatible) {
                emit("VERSION_MISMATCH", pid); break;
            }
            if(cleanLocal) {
                if(_wcsicmp(parentDirectory(exePath).c_str(),gameDirectory.c_str()) || _wcsicmp(parentDirectory(dllPath).c_str(),gameDirectory.c_str()) || _wcsicmp(parentDirectory(stormPath).c_str(),gameDirectory.c_str())) {emit("CLEAN_LOCAL_MODULE_PATH_MISMATCH",pid);break;}
            }
            emit("REQUIRED_MODULES_READY",pid);
            int verification{};
            for(int attempt=0;attempt<30;attempt++) {verification=verifyLive(pid,cleanLocal);if(verification!=7) break;Sleep(100);}
            if(verification) {emit(verification==8?"PLATFORM_RUNTIME_CONFLICT":"MODULE_VERIFICATION_FAILED",pid);break;}
            emit("REQUIRED_SYMBOLS_VERIFIED",pid);
            emit("MAP_PROFILE_READY",pid);
            std::wstring mutexName = mappingName(pid) + L".owner";
            mutex = CreateMutexW(nullptr, TRUE, mutexName.c_str());
            if (!mutex || GetLastError() == ERROR_ALREADY_EXISTS) { emit("SESSION_ALREADY_OWNED", pid); break; }
            mapping = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, sizeof(Control), mappingName(pid).c_str());
            if (!mapping || GetLastError() == ERROR_ALREADY_EXISTS) { emit("SESSION_REQUIRES_GAME_RESTART", pid); break; }
            c = static_cast<Control*>(MapViewOfFile(mapping, FILE_MAP_ALL_ACCESS, 0, 0, sizeof(Control)));
            if (!c) { emit("BRIDGE_FAILED", pid); break; }
            memset(c, 0, sizeof(*c)); c->magic = Magic; c->schema = 2;
            c->runtimeIndex=-1; c->mapIndex=-1;
            c->cleanLocal=cleanLocal;
            c->controllerPid = GetCurrentProcessId(); c->heartbeat = GetTickCount(); c->enabled = 1;
            strcpy_s(c->configHash, config.c_str());
            gameProcess = OpenProcess(PROCESS_CREATE_THREAD | PROCESS_QUERY_INFORMATION | PROCESS_VM_OPERATION |
                                      PROCESS_VM_WRITE | PROCESS_VM_READ | SYNCHRONIZE, FALSE, pid);
            if (!gameProcess) { bridgeFailure("OPEN_TARGET_FOR_BRIDGE",pid,GetLastError());c->restoreDone=1;emit("BRIDGE_FAILED",pid,c);break; }
            if (!injectBridge(gameProcess, pid, bridgeMayRun)) { if(!bridgeMayRun)c->restoreDone=1;emit("BRIDGE_FAILED",pid,c);break; }
            handledPid = pid;
            emit("BRIDGE_READY",pid,c);
        }
        InterlockedExchange(reinterpret_cast<volatile LONG*>(&c->heartbeat), static_cast<LONG>(GetTickCount()));
        if(c->compilerHits>reportedCompilerHits) {reportedCompilerHits=c->compilerHits;emit("NEW_JASS_INTERCEPT_POINT_HIT",pid,c);}
        const char* state = "BRIDGE_STARTING";
        switch (c->phase) {
            case Installed: state = "ARMED"; break;
            case ScriptPatched: state = "SCRIPT_INTERCEPTED"; break;
            case Fault: state = c->error==3?"UNKNOWN_MAP":c->failedSymbol[0]?"PLATFORM_RUNTIME_CONFLICT":"FAULT"; break;
            case Restored: state = "RESTORED"; break;
            case RestoreConflict: state = "RESTORE_CONFLICT"; break;
        }
        emit(state, pid, c);
        if(cleanLocal && c->phase==Fault) {emit(c->failedSymbol[0]?"EXTERNAL_RUNTIME_MODIFICATION_DETECTED":"FAULT",pid,c);break;}
        if(cleanLocal && c->applyChecks>0 && c->applyFailures==0 && c->runtimeIndex>=0 && c->mapIndex>=0 &&
           c->lastFinal==static_cast<LONG>(MapProfiles[c->mapIndex].alchemyIndex)) {emit("CLEAN_LOCAL_TEST_PASS",pid,c);break;}
        // Keep the read-only process watcher alive after a bridge fault so configuration
        // unfreezes when this Warcraft process exits. The bridge has already turned OFF.
        Sleep(500);
    }
    if (c) {
        InterlockedExchange(&c->enabled, 0); InterlockedExchange(&c->shutdown, 1);
        // The bridge acknowledges the IAT restoration before the controller exits.
        DWORD start = GetTickCount();
        while (!c->restoreDone && c->phase != RestoreConflict && GetTickCount() - start < 4000 &&
               gameProcess && WaitForSingleObject(gameProcess, 0) == WAIT_TIMEOUT) Sleep(50);
        emit(c->phase == RestoreConflict ? "RESTORE_CONFLICT" : c->restoreDone ? "RESTORED" : "RESTORE_PENDING", handledPid, c);
        UnmapViewOfFile(c);
    }
    if (mapping) CloseHandle(mapping);
    if (mutex) { ReleaseMutex(mutex); CloseHandle(mutex); }
    if (gameProcess) CloseHandle(gameProcess);
    if (cleanProcess) CloseHandle(cleanProcess);
    CloseHandle(parent); return 0;
}
