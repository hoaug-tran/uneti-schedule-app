!define ELECTRON_UPDATE_OPTION "--updated"
!define ELECTRON_REOPEN_OPTION "--force-run"
!define ELECTRON_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\bc0f4c12-6a37-56a4-9707-bda2a3add302"
!define ELECTRON_PROFILE_DIR "uneti-schedule-widget"
!define ELECTRON_UPDATE_CACHE_DIR "uneti-schedule-widget-updater"
!define ELECTRON_LOGIN_CREDENTIAL "LegacyGeneric:target=uneti-schedule-app/cookies"

!macro DELETE_ELECTRON_DATA
  ReadRegStr $R0 HKCU "${ELECTRON_UNINSTALL_KEY}" "UninstallString"
  ReadRegStr $R1 HKLM "${ELECTRON_UNINSTALL_KEY}" "UninstallString"
  ${If} "$R0$R1" == ""
    RMDir /r "$APPDATA\${ELECTRON_PROFILE_DIR}"
    RMDir /r "$LOCALAPPDATA\${ELECTRON_UPDATE_CACHE_DIR}"
    nsExec::Exec 'cmdkey /delete:${ELECTRON_LOGIN_CREDENTIAL}'
    Pop $R0
  ${EndIf}
!macroend
