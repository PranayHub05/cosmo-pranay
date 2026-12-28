# What Cosmo's installer asks, besides the folder: whether you accept the terms, and which shortcuts you want. electron-builder finds this file by its name
# and puts the macros in their places. An update installs silently: it shows none of these pages and leaves folder and shortcuts as they are.

!define TERMS "https://cosmo-gate.vercel.app/terms"
!define TOAST_KEY "Software\Classes\AppUserModelId\${APP_ID}"

# For the person who installs it, always. That needs no administrator, and neither do the updates.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

# ---- first page: the terms

!macro customWelcomePage
  Var accepted
  Var acceptBox
  Var noDesktop # 1 when that shortcut isn't wanted. Installed silently, nobody was asked, and it stays empty
  Var noMenu
  Var desktopBox
  Var menuBox

  Page custom termsPage termsLeave

  Function termsPage
    !insertmacro MUI_HEADER_TEXT "Terms and conditions" "Please read them before you install Cosmo."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 20u "Cosmo is free, and what you enter stays on your computer. The rest is in the terms and conditions, in plain words."
    Pop $0
    ${NSD_CreateLink} 0 30u 100% 12u "Read the terms and conditions"
    Pop $0
    ${NSD_OnClick} $0 openTerms
    ${NSD_CreateCheckbox} 0 54u 100% 12u "I &accept the terms and conditions"
    Pop $acceptBox
    ${NSD_SetState} $acceptBox $accepted
    ${NSD_OnClick} $acceptBox termsTicked
    Push $acceptBox
    Call termsTicked
    nsDialogs::Show
  FunctionEnd

  Function openTerms
    Pop $0
    ExecShell "open" "${TERMS}"
  FunctionEnd

  Function termsTicked # it goes on only with a tick
    Pop $0
    ${NSD_GetState} $acceptBox $accepted
    GetDlgItem $0 $HWNDPARENT 1
    EnableWindow $0 $accepted
  FunctionEnd

  Function termsLeave
    ${If} $accepted != ${BST_CHECKED}
      Abort
    ${EndIf}
  FunctionEnd
!macroend

# ---- after the folder: the shortcuts, and whether the folder will do

!macro customPageAfterChangeDir
  Page custom shortcutsPage shortcutsLeave

  # Cosmo gets a folder of its own, always: an update and the uninstaller remove the whole folder, with everything that is in it.
  Function shortcutsPage
    ${GetFileName} "$INSTDIR" $0
    ${If} $0 != "${APP_FILENAME}"
      StrCpy $0 "$INSTDIR" 1 -1
      ${If} $0 == "\"
        StrCpy $INSTDIR "$INSTDIR${APP_FILENAME}"
      ${Else}
        StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
      ${EndIf}
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Shortcuts" "Choose where you want to find Cosmo."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateCheckbox} 0 0 100% 12u "Create a &desktop shortcut"
    Pop $desktopBox
    ${If} $noDesktop != 1
      ${NSD_Check} $desktopBox
    ${EndIf}
    ${NSD_CreateCheckbox} 0 18u 100% 12u "Create a &start menu shortcut"
    Pop $menuBox
    ${If} $noMenu != 1
      ${NSD_Check} $menuBox
    ${EndIf}
    ${NSD_CreateLabel} 0 48u 100% 10u "Cosmo will be installed in this folder:"
    Pop $0
    ${NSD_CreateLabel} 0 60u 100% 30u "$INSTDIR"
    Pop $0
    ${NSD_OnBack} shortcutsTicked
    nsDialogs::Show
  FunctionEnd

  Function shortcutsTicked # what is ticked, also for whoever goes back and comes again
    ${NSD_GetState} $desktopBox $0
    IntOp $noDesktop $0 !
    ${NSD_GetState} $menuBox $0
    IntOp $noMenu $0 !
  FunctionEnd

  Function shortcutsLeave
    Call shortcutsTicked
    ${DirState} "$INSTDIR" $0
    ${If} $INSTDIR == "$APPDATA\${PRODUCT_NAME}" # where the study record is, or will be
      StrCpy $0 1
    ${ElseIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${OrIf} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      StrCpy $0 0 # a Cosmo that is there already
    ${EndIf}
    ${If} $0 == 1
      MessageBox MB_OK|MB_ICONEXCLAMATION "Cosmo needs a folder of its own, and this one is for other files:$\r$\n$INSTDIR$\r$\n$\r$\nGo back and choose another one."
      Abort
    ${EndIf}

    ClearErrors
    CreateDirectory "$INSTDIR"
    FileOpen $0 "$INSTDIR\try.tmp" w
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Windows doesn't let Cosmo write to this folder:$\r$\n$INSTDIR$\r$\n$\r$\nGo back and choose another one."
      Abort
    ${EndIf}
    FileClose $0
    Delete "$INSTDIR\try.tmp"
    RMDir "$INSTDIR" # only if it is empty
  FunctionEnd
!macroend

# ---- by now both shortcuts are there. What isn't wanted goes

!macro customInstall
  ${IfNot} ${Silent}
    ${If} $noDesktop == 1
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
    # Windows shows an app's notifications, such as the bell, only if it knows its name: from the start menu, or else from here.
    ${If} $noMenu == 1
      WinShell::UninstShortcut "$newStartMenuLink"
      Delete "$newStartMenuLink"
      StrCpy $launchLink "$appExe"
      WriteRegStr HKCU "${TOAST_KEY}" "DisplayName" "${PRODUCT_NAME}"
    ${Else}
      DeleteRegKey HKCU "${TOAST_KEY}"
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
    DeleteRegKey HKCU "${TOAST_KEY}"
  ${EndIf}
!macroend
