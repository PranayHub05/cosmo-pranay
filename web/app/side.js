// The section at the left of Practice: what there is to practise, beside whatever of it is open.
import { classes, html, shared, useEffect, useState } from './lib.js'
import { Button, Icon } from './ui.js'

/** Open or shut, as you left it. In a small window it has no room beside the page, so it opens over it, and only for the moment. */
const side = shared((() => { try { return localStorage.cosmoPractice !== 'shut' } catch { return true } })()), small = matchMedia('(max-width: 840px)')
function useSmall() { const [is, set] = useState(small.matches); useEffect(() => { const f = () => set(small.matches); small.addEventListener('change', f); return () => small.removeEventListener('change', f) }, []); return is }

export function Framed({ here, children }) {
  const kept = side.use(), over = useSmall(), [now, setNow] = useState(false), open = over ? now : kept
  const toggle = () => { if (over) return setNow(!now); side.set(!kept); try { localStorage.cosmoPractice = kept ? 'shut' : 'open' } catch { /* private window: it opens again the next time */ } }
  useEffect(() => { if (!over || !now) return; const f = e => { if (e.key === 'Escape') setNow(false) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [over, now])
  const link = (to, name, icon, text) => html`<a href=${to} aria-current=${here === name ? 'page' : null} onClick=${() => setNow(false)}><${Icon} name=${icon} />${text}</a>`
  const button = html`<${Button} kind="quiet" icon="panel" title=${open ? 'Slide it shut' : 'PYQs and mixed tests'} aria-label=${open ? 'Slide this section shut' : 'Open the section with PYQs and mixed tests'} aria-expanded=${open} aria-controls="kinds" onClick=${toggle} />`
  return html`<div class=${classes('with-side', open ? 'open' : 'shut')}><aside onClick=${e => { if (e.target === e.currentTarget) setNow(false) }}>${button}
      <nav id="kinds" aria-label="What to practise" inert=${!open}>${over && button}${link('#/practice', 'pyqs', 'questions', 'PYQs')}${link('#/practice/test', 'test', 'shuffle', 'Mixed test')}</nav></aside>
    <div class="beside">${children}</div></div>`
}
