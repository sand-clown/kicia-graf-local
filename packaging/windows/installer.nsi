Unicode true

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APP_NAME "Kicia Graf"
!ifndef APP_VERSION
    !error "APP_VERSION musi pochodzić z pliku VERSION."
!endif
!define APP_PUBLISHER "sand-clown"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\KiciaGraf"

Name "${APP_NAME}"
OutFile "dist\windows-installer\KiciaGraf-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Kicia Graf"
InstallDirRegKey HKCU "Software\KiciaGraf" "InstallDir"

RequestExecutionLevel user
SetCompressor /SOLID lzma

VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileDescription" "Kicia Graf Local"
VIAddVersionKey "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey "LegalCopyright" "MIT License"

!define MUI_ICON "packaging\windows\kicia-graf.ico"
!define MUI_UNICON "packaging\windows\kicia-graf.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\KiciaGraf.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Uruchom Kicia Graf"
!define MUI_FINISHPAGE_RUN_NOTCHECKED

!insertmacro MUI_PAGE_LICENSE "LICENSE"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Polish"


Function DetectWebView2
    SetRegView 64

    ClearErrors
    ReadRegStr $0 HKLM \
        "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" \
        "pv"

    ${If} $0 != ""
    ${AndIf} $0 != "0.0.0.0"
        Push "1"
        Return
    ${EndIf}

    ClearErrors
    ReadRegStr $0 HKCU \
        "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" \
        "pv"

    ${If} $0 != ""
    ${AndIf} $0 != "0.0.0.0"
        Push "1"
        Return
    ${EndIf}

    Push "0"
FunctionEnd


Section "Kicia Graf" SEC_MAIN
    SetShellVarContext current
    Call DetectWebView2
    Pop $0

    ${If} $0 != "1"
        MessageBox MB_ICONINFORMATION|MB_OK \
            "Kicia Graf wymaga Microsoft Edge WebView2 Runtime.$\r$\n$\r$\nRuntime zostanie doinstalowany automatycznie."

        DetailPrint "Instalowanie Microsoft WebView2 Runtime..."

        InitPluginsDir
        SetOutPath "$PLUGINSDIR"
        File "packaging\windows\MicrosoftEdgeWebView2Setup.exe"

        ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebView2Setup.exe" /silent /install' $1

        ${If} $1 != 0
        ${AndIf} $1 != 3010
            MessageBox MB_ICONSTOP \
                "Nie udało się zainstalować WebView2 Runtime. Kod błędu: $1"
            Abort
        ${EndIf}

        Call DetectWebView2
        Pop $0

        ${If} $0 != "1"
            MessageBox MB_ICONSTOP \
                "WebView2 Runtime nie został wykryty po instalacji. Instalacja Kicia Graf została przerwana."
            Abort
        ${EndIf}
    ${Else}
        DetailPrint "WebView2 Runtime jest już zainstalowany."
    ${EndIf}

    SetOutPath "$INSTDIR"
    File /r "dist\windows\KiciaGraf\*.*"

    CreateDirectory "$SMPROGRAMS\Kicia Graf"
    CreateShortcut "$SMPROGRAMS\Kicia Graf\Kicia Graf.lnk" \
        "$INSTDIR\KiciaGraf.exe" "" "$INSTDIR\KiciaGraf.exe" 0

    WriteUninstaller "$INSTDIR\Uninstall.exe"

    WriteRegStr HKCU "Software\KiciaGraf" "InstallDir" "$INSTDIR"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME}"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${APP_PUBLISHER}"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd


Section "Uninstall"
    SetShellVarContext current
    Delete "$SMPROGRAMS\Kicia Graf\Kicia Graf.lnk"
    RMDir "$SMPROGRAMS\Kicia Graf"

    DeleteRegKey HKCU "${UNINSTALL_KEY}"
    DeleteRegKey HKCU "Software\KiciaGraf"

    ; Projekty i ustawienia użytkownika pozostają poza katalogiem instalacji.
    RMDir /r "$INSTDIR"
SectionEnd
