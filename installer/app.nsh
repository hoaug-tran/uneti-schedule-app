!define APP_ID "com.hoaug.uneti.schedule"
!define APP_NAME "Widget lịch học UNETI"
!define PUBLISHER "hoaug"
!define HOMEPAGE "https://github.com/hoaug-tran/uneti-schedule-app"
!define RESOURCES "..\resources"
!define BINARY "..\target\release\uneti-schedule-widget.exe"

!define INSTALL_DIR "$LOCALAPPDATA\Programs\UNETI Schedule Widget"
!define EXECUTABLE "uneti-schedule-widget.exe"
!define NEW_EXECUTABLE "uneti-schedule-widget.new"
!define UNINSTALLER "uninstall.exe"
!define NOTIFICATION_ICON "notification.png"

!define UPDATE_OPTION "/UPDATE"
!define REOPEN_OPTION "/R"
!define QUIT_ARGUMENT "--quit"
!define UNLOCK_CHECKS 20
!define UNLOCK_CHECK_INTERVAL 250

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
!define NOTIFICATION_KEY "Software\Classes\AppUserModelId\${APP_ID}"
!define AUTOSTART_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define AUTOSTART_CHOICE_KEY "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

!macro VERSION_INFO
  !searchparse /noerrors "${VERSION}" "" VERSION_CORE "-"
  !ifndef VERSION_CORE
    !define VERSION_CORE "${VERSION}"
  !endif
  VIProductVersion "${VERSION_CORE}.0"
  VIAddVersionKey "ProductName" "${APP_NAME}"
  VIAddVersionKey "ProductVersion" "${VERSION}"
  VIAddVersionKey "CompanyName" "${PUBLISHER}"
  VIAddVersionKey "FileDescription" "${APP_NAME}"
  VIAddVersionKey "FileVersion" "${VERSION}"
  VIAddVersionKey "LegalCopyright" "${PUBLISHER}"
!macroend

!macro CLOSE_APP PREFIX
  Function ${PREFIX}CloseApp
    ${IfNot} ${FileExists} "$INSTDIR\${EXECUTABLE}"
      Return
    ${EndIf}
    ExecWait '"$INSTDIR\${EXECUTABLE}" ${QUIT_ARGUMENT}'
    ${For} $R0 1 ${UNLOCK_CHECKS}
      ClearErrors
      FileOpen $R1 "$INSTDIR\${EXECUTABLE}" a
      ${IfNot} ${Errors}
        FileClose $R1
        Return
      ${EndIf}
      Sleep ${UNLOCK_CHECK_INTERVAL}
    ${Next}
    nsExec::Exec 'taskkill /F /IM "${EXECUTABLE}"'
    Pop $R1
    Sleep ${UNLOCK_CHECK_INTERVAL}
  FunctionEnd
!macroend

!insertmacro CLOSE_APP ""
!insertmacro CLOSE_APP "un."

!macro REGISTER_APP
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\${EXECUTABLE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "${HOMEPAGE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALLER}"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\${UNINSTALLER}" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $R0 $R1 $R2
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" $R0
  WriteRegStr HKCU "${NOTIFICATION_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${NOTIFICATION_KEY}" "IconUri" "$INSTDIR\${NOTIFICATION_ICON}"
!macroend

!macro UNREGISTER_APP
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegKey HKCU "${NOTIFICATION_KEY}"
  DeleteRegValue HKCU "${AUTOSTART_KEY}" "${APP_ID}"
  DeleteRegValue HKCU "${AUTOSTART_CHOICE_KEY}" "${APP_ID}"
!macroend
