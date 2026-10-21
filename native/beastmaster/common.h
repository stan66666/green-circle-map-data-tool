#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wincrypt.h>
#include <tlhelp32.h>
#include <string>
#include <vector>
#include <cstdio>
#include <algorithm>
#include "profile.generated.h"

namespace bmsl {
constexpr DWORD Magic = 0x424d534c;
enum NativeIndex { JassLoader, Register, Tls, Find, SpellAbility, TriggerUnit, UnitType, SpellTarget, AbilityLevel };
constexpr DWORD UnknownProcess = MAXDWORD;
enum Phase : LONG { Initial, Installed, ScriptPatched, Restored, Fault, RestoreConflict };
struct Control {
    DWORD magic, schema, controllerPid, heartbeat;
    volatile LONG enabled, shutdown, frozen, phase, error, restoreDone;
    volatile LONG primaryHits, secondaryHits, applyChecks, applyFailures;
    volatile LONG lastSite, lastOriginal, lastFinal, seventhPreserved;
    char configHash[65];
    volatile LONG runtimeIndex, mapIndex;
    DWORD cleanLocal, failedModule, failedRva;
    char failedSymbol[64];
    volatile LONG compilerHits;
};
static_assert(sizeof(void*) == 4, "This bridge supports only x86 Warcraft.");
inline std::wstring mappingName(DWORD pid) { return L"Local\\GreenCircle.Beastmaster." + std::to_wstring(pid); }
inline std::wstring modulePath(HMODULE module = nullptr) {
    wchar_t buffer[32768]{}; DWORD n = GetModuleFileNameW(module, buffer, 32768);
    return n && n < 32768 ? std::wstring(buffer, n) : L"";
}
inline std::wstring parentDirectory(const std::wstring& path) { return path.substr(0, path.find_last_of(L"\\/")); }
inline std::string finishHash(HCRYPTHASH hash) {
    BYTE digest[32]{}; DWORD count = sizeof(digest);
    if (!CryptGetHashParam(hash, HP_HASHVAL, digest, &count, 0) || count != 32) return {};
    std::string result; result.reserve(64);
    for (BYTE value : digest) { char b[3]{}; sprintf_s(b, "%02x", value); result += b; }
    return result;
}
inline std::string hashBytes(const void* data, DWORD length) {
    HCRYPTPROV provider{}; HCRYPTHASH hash{}; std::string result;
    if (CryptAcquireContextW(&provider, nullptr, nullptr, PROV_RSA_AES, CRYPT_VERIFYCONTEXT)) {
        if (CryptCreateHash(provider, CALG_SHA_256, 0, 0, &hash)) {
            if (CryptHashData(hash, static_cast<const BYTE*>(data), length, 0)) result = finishHash(hash);
            CryptDestroyHash(hash);
        }
        CryptReleaseContext(provider, 0);
    }
    return result;
}
inline std::string hashFile(const std::wstring& path) {
    HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                             nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
    if (file == INVALID_HANDLE_VALUE) return {};
    HCRYPTPROV provider{}; HCRYPTHASH hash{}; std::string result;
    if (CryptAcquireContextW(&provider, nullptr, nullptr, PROV_RSA_AES, CRYPT_VERIFYCONTEXT)) {
        if (CryptCreateHash(provider, CALG_SHA_256, 0, 0, &hash)) {
            BYTE buffer[65536]; DWORD count{}; bool success = true;
            for (;;) {
                if (!ReadFile(file, buffer, sizeof(buffer), &count, nullptr)) { success = false; break; }
                if (!count) break;
                if (!CryptHashData(hash, buffer, count, 0)) { success = false; break; }
            }
            if (success) result = finishHash(hash);
            CryptDestroyHash(hash);
        }
        CryptReleaseContext(provider, 0);
    }
    CloseHandle(file); return result;
}
inline bool isHexHash(const std::string& value) {
    return value.size() == 64 && std::all_of(value.begin(), value.end(), [](char c) {
        return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
    });
}
inline bool readable(const void* pointer, SIZE_T count) {
    if (!pointer || !count) return false;
    const BYTE* cursor = static_cast<const BYTE*>(pointer);
    while (count) {
        MEMORY_BASIC_INFORMATION info{};
        if (!VirtualQuery(cursor, &info, sizeof(info)) || info.State != MEM_COMMIT ||
            (info.Protect & (PAGE_NOACCESS | PAGE_GUARD))) return false;
        SIZE_T available = static_cast<const BYTE*>(info.BaseAddress) + info.RegionSize - cursor;
        if (!available) return false;
        SIZE_T step = (std::min)(available, count); cursor += step; count -= step;
    }
    return true;
}
inline std::wstring ansiPath(const char* input) {
    int count = MultiByteToWideChar(CP_ACP, 0, input, -1, nullptr, 0);
    if (count < 2 || count > 32768) return {};
    std::wstring output(static_cast<size_t>(count), L'\0');
    if (!MultiByteToWideChar(CP_ACP, 0, input, -1, output.data(), count)) return {};
    output.pop_back(); return output;
}
struct ProcessDetectionDiagnostic { const char* check=""; DWORD winError{}, candidatePid{}; };
inline ProcessDetectionDiagnostic processDetectionDiagnostic;
inline DWORD findWarcraft(const std::wstring& gameDirectory) {
    processDetectionDiagnostic={};
    HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) {processDetectionDiagnostic={"PROCESS_SNAPSHOT",GetLastError(),0};return UnknownProcess;}
    PROCESSENTRY32W entry{}; entry.dwSize = sizeof(entry); DWORD found{};
    if (!Process32FirstW(snapshot, &entry)) {processDetectionDiagnostic={"PROCESS_ENUMERATION",GetLastError(),0};CloseHandle(snapshot);return UnknownProcess;}
    do {
        if (_wcsicmp(entry.szExeFile, L"War3.exe")) continue;
        HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, entry.th32ProcessID);
        if (!process) {
            if (GetLastError() == ERROR_ACCESS_DENIED) {processDetectionDiagnostic={"OPEN_PROCESS",GetLastError(),entry.th32ProcessID};found=UnknownProcess;break;}
            continue;
        }
        wchar_t path[32768]{}; DWORD length = 32768;
        if (!QueryFullProcessImageNameW(process, 0, path, &length)) {processDetectionDiagnostic={"QUERY_EXE_PATH",GetLastError(),entry.th32ProcessID};found=UnknownProcess;}
        else {
            std::wstring actual(path,length);
            bool accepted = !_wcsicmp(parentDirectory(actual).c_str(),gameDirectory.c_str());
            std::string identity=hashFile(actual);
            for (const auto& profile: RuntimeProfiles) if(identity==profile.warcraftHash) accepted=true;
            if(accepted) { if(found && found!=entry.th32ProcessID) {processDetectionDiagnostic={"MULTIPLE_MATCHING_PROCESSES",0,entry.th32ProcessID};found=UnknownProcess;CloseHandle(process);break;} found=entry.th32ProcessID; }
        }
        CloseHandle(process);
        if (found==UnknownProcess) break;
    } while (Process32NextW(snapshot, &entry));
    CloseHandle(snapshot); return found;
}
inline bool supportedFiles(const std::wstring& gameDirectory, const std::wstring& map, const std::wstring& gameDll) {
    const auto warcraft=hashFile(gameDirectory+L"\\War3.exe"), gameHash=hashFile(gameDll), storm=hashFile(gameDirectory+L"\\Storm.dll"), mapHash=hashFile(map);
    bool runtime=false, source=false;
    for(const auto& profile:RuntimeProfiles) if(warcraft==profile.warcraftHash && gameHash==profile.gameHash && storm==profile.stormHash) runtime=true;
    for(const auto& profile:MapProfiles) if(mapHash==profile.mapHash) source=true;
    return runtime && source;
}
// Shared by the live getter and native automated tests; no random function or global IP mutation.
inline bool validScope(LONG site, LONG result, DWORD unitType, DWORD ability, DWORD target, const VerifiedMap& map=MapProfiles[0]) {
    return (site == 1 || site == 2 || site == -1 || site == -2) && result >= 1 && result <= static_cast<LONG>(map.poolSize) &&
           (unitType == map.towers[0] || unitType == map.towers[1]) && ability == map.capture && target != 0;
}
inline bool healthy(const Control* control, DWORD now) {
    return control && control->magic == Magic && control->schema == 2 && control->enabled == 1 &&
           control->shutdown == 0 && static_cast<DWORD>(now - control->heartbeat) <= 3000;
}
inline bool validCallContext(const VerifiedRuntime& profile, BYTE* base, void* returnAddress, void* callerFrame, void** stack) {
    if(returnAddress!=base+profile.fileReaderReturn) return false;
    void* loaderReturn{}; void* mapReturn{};
    if(profile.contextMode==2) {
        DWORD first=profile.stackOffsets[0],second=profile.stackOffsets[1];
        if(first>second || second>4096 || !readable(stack,second+sizeof(void*))) return false;
        loaderReturn=*reinterpret_cast<void**>(reinterpret_cast<BYTE*>(stack)+first);
        mapReturn=*reinterpret_cast<void**>(reinterpret_cast<BYTE*>(stack)+second);
    } else if(profile.contextMode==1) {
        if(!readable(callerFrame,8)) return false;
        auto frame=static_cast<void**>(callerFrame); loaderReturn=frame[1];
        if(!readable(frame[0],8)) return false;mapReturn=static_cast<void**>(frame[0])[1];
    } else return false;
    return (loaderReturn==base+profile.jassReturns[0] || loaderReturn==base+profile.jassReturns[1]) &&
           (mapReturn==base+profile.mapReturns[0] || mapReturn==base+profile.mapReturns[1]);
}
}
