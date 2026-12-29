Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "MUI2.nsh"
!include "WinVer.nsh"
!include "x64.nsh"
!include "app.nsh"
!include "electron.nsh"

Name "${APP_NAME}"
OutFile "${OUTPUT}"
InstallDir "${INSTALL_DIR}"
BrandingText "${APP_NAME} ${VERSION}"

!define MUI_ICON "${RESOURCES}\icon.ico"
!define MUI_UNICON "${RESOURCES}\icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "sidebar.bmp"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Tạo lối tắt trên màn hình"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION CreateDesktopShortcut

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_COMPONENTSPAGE_NODESC
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

!insertmacro VERSION_INFO

!macro HAS_OPTION OPTION RESULT
  ${GetParameters} $R8
  ClearErrors
  ${GetOptions} $R8 "${OPTION}" $R9
  ${If} ${Errors}
    StrCpy ${RESULT} 0
  ${Else}
    StrCpy ${RESULT} 1
  ${EndIf}
!macroend

Var IsUpdate
Var IsElectronUpdate
Var ShouldReopen

Function .onInit
  ${IfNot} ${AtLeastWin10}
  ${OrIfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "${APP_NAME} cần Windows 10 trở lên, bản 64-bit." /SD IDOK
    Abort
  ${EndIf}
  !insertmacro HAS_OPTION "${UPDATE_OPTION}" $IsUpdate
  !insertmacro HAS_OPTION "${ELECTRON_UPDATE_OPTION}" $IsElectronUpdate
  !insertmacro HAS_OPTION "${REOPEN_OPTION}" $ShouldReopen
  !insertmacro HAS_OPTION "${ELECTRON_REOPEN_OPTION}" $R0
  ${If} $R0 = 1
    StrCpy $ShouldReopen 1
  ${EndIf}
FunctionEnd

Function OpenApp
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXECUTABLE}"'
FunctionEnd

Function CreateDesktopShortcut
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${EXECUTABLE}"
FunctionEnd

Function UpdateDesktopShortcut
  ${If} $IsUpdate = 1
    Return
  ${EndIf}
  ${If} $IsElectronUpdate = 1
  ${AndIfNot} ${FileExists} "$DESKTOP\${APP_NAME}.lnk"
  ${AndIfNot} ${FileExists} "$COMMONDESKTOP\${APP_NAME}.lnk"
    Return
  ${EndIf}
  Call CreateDesktopShortcut
FunctionEnd

Function StopOnError
  ${IfNot} ${Errors}
    Return
  ${EndIf}
  Delete "$INSTDIR\${NEW_EXECUTABLE}"
  ${If} $ShouldReopen = 1
  ${AndIf} ${FileExists} "$INSTDIR\${EXECUTABLE}"
    Call OpenApp
  ${EndIf}
  MessageBox MB_OK|MB_ICONSTOP "Không ghi được file vào $INSTDIR. Hãy kiểm tra dung lượng ổ đĩa rồi thử lại." /SD IDOK
  SetErrorLevel 2
  Abort
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  SetOverwrite try
  ClearErrors
  File "/oname=${NEW_EXECUTABLE}" "${BINARY}"
  Call StopOnError
  Call CloseApp
  ClearErrors
  Delete "$INSTDIR\${EXECUTABLE}"
  Call StopOnError
  Rename "$INSTDIR\${NEW_EXECUTABLE}" "$INSTDIR\${EXECUTABLE}"
  Call StopOnError
  File "/oname=${NOTIFICATION_ICON}" "${RESOURCES}\uneti.png"
  WriteUninstaller "$INSTDIR\${UNINSTALLER}"

  CreateShortcut "$SMPROGRAMS\${APP_NAME}.lnk" "$INSTDIR\${EXECUTABLE}"
  !insertmacro REGISTER_APP
  ${If} ${Silent}
    Call UpdateDesktopShortcut
    ${If} $ShouldReopen = 1
      Call OpenApp
    ${EndIf}
  ${EndIf}
SectionEnd

Section "un.Ứng dụng"
  SectionIn RO
  Call un.CloseApp
  Delete "$INSTDIR\${EXECUTABLE}"
  Delete "$INSTDIR\${NEW_EXECUTABLE}"
  Delete "$INSTDIR\${NOTIFICATION_ICON}"
  Delete "$INSTDIR\${UNINSTALLER}"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
  RMDir /r "$TEMP\${APP_ID}.update"
  Delete "$SMPROGRAMS\${APP_NAME}.lnk"
  Delete "$DESKTOP\${APP_NAME}.lnk"
  !insertmacro UNREGISTER_APP
SectionEnd

Section /o "un.Đăng nhập, lịch, bảng điểm, trò chuyện và cài đặt đã lưu"
  RMDir /r "$APPDATA\${APP_ID}"
  RMDir /r "$LOCALAPPDATA\${APP_ID}"
  !insertmacro DELETE_ELECTRON_DATA
SectionEnd
