!define ELECTRON_UPDATER_RELAUNCH_FLAG "--force-run"
!define ELECTRON_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\bc0f4c12-6a37-56a4-9707-bda2a3add302"
!define ELECTRON_PROFILE_DIR "uneti-schedule-widget"
!define ELECTRON_UPDATE_CACHE_DIR "uneti-schedule-widget-updater"
!define ELECTRON_LOGIN_CREDENTIAL "LegacyGeneric:target=uneti-schedule-app/cookies"
!define AUTOSTART_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define AUTOSTART_CHOICE_KEY "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

!macro NSIS_HOOK_POSTINSTALL
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "${ELECTRON_UPDATER_RELAUNCH_FLAG}" $R1
  ${IfNot} ${Errors}
    nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
  ${EndIf}
!macroend

!macro DELETE_ELECTRON_DATA
  ReadRegStr $R0 HKCU "${ELECTRON_UNINSTALL_KEY}" "UninstallString"
  ReadRegStr $R1 HKLM "${ELECTRON_UNINSTALL_KEY}" "UninstallString"
  ${If} "$R0$R1" == ""
    RmDir /r "$APPDATA\${ELECTRON_PROFILE_DIR}"
    RmDir /r "$LOCALAPPDATA\${ELECTRON_UPDATE_CACHE_DIR}"
    nsExec::Exec 'cmdkey /delete:${ELECTRON_LOGIN_CREDENTIAL}'
    Pop $R0
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "${AUTOSTART_KEY}" "${BUNDLEID}"
    DeleteRegValue HKCU "${AUTOSTART_CHOICE_KEY}" "${BUNDLEID}"
    ${If} $DeleteAppDataCheckboxState = 1
      !insertmacro DELETE_ELECTRON_DATA
    ${EndIf}
  ${EndIf}
!macroend
