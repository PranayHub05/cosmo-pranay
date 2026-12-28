// Newer versions. Cosmo looks for one soon after it opens and a few times a day, fetches it in the background, and installs it when it closes: see
// main.mjs. It goes straight to the newest there is. What it fetched has to have the checksum that was published with it.
import { Notification } from 'electron'
import updater from 'electron-updater'

const FIRST = 20_000, EVERY = 6 * 3_600_000

/** `tell` hears of a version that is here and ready, or null when there is none to install any more. Where to look is in resources/app-update.yml, which comes with the installer. */
export function createUpdates({ tell, log }) {
  const { autoUpdater } = updater
  let ready = null, wanted = false, clocks = [], last = ''
  autoUpdater.autoInstallOnAppQuit = false // it waits until the data file is closed
  autoUpdater.logger = null
  autoUpdater.on('update-downloaded', ({ version }) => { ready = version; if (wanted) tell(version) })
  // No network, or GitHub has other things to do: the next look will do. The same trouble is written down once.
  const trouble = e => { const what = `No newer version could be fetched: ${e.message.split('\n')[0]}`; if (what !== last) log(last = what) }
  autoUpdater.on('error', trouble)
  const look = () => autoUpdater.checkForUpdates().catch(() => {})

  return {
    get ready() { return wanted ? ready : null },
    /** Whether new versions are wanted at all. */
    want(on) {
      if (on !== wanted) { wanted = on; clocks.forEach(clearInterval); clocks = on ? [setTimeout(look, FIRST), setInterval(look, EVERY)] : [] }
      if (ready) tell(on ? ready : null) // also to a program that had to be started again
    },
    /** Looks now instead of at the next turn. */
    look() { if (wanted) look() },
    /** Installs what is ready, and opens Cosmo again afterwards if asked to. False if there is nothing to install. */
    install(again) {
      if (!wanted || !ready) return false
      if (Notification.isSupported()) new Notification({ title: `Cosmo ${ready} is being installed`, body: again ? 'It opens again by itself in a moment.' : 'That takes a few seconds. Your data stays where it is.' }).show()
      autoUpdater.quitAndInstall(true, again)
      return true
    },
  }
}
