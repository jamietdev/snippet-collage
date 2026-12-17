import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree/wght.css'
import './styles/index.css'
import { Home } from './site/Home'
import { About } from './site/About'
import { Privacy, Terms } from './site/Legal'
import { Credits } from './site/Credits'
import { ConsentNote } from './site/ConsentNote'
import { ErrorScreen } from './components/ErrorScreen'

// The editor (and everything it pulls in) loads only when someone opens it.
const App = lazy(() => import('./App.tsx'))

/** One page per address; links between them are ordinary page loads. */
function Page() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  switch (path) {
    case '/canvas':
      return (
        <Suspense fallback={null}>
          <App />
        </Suspense>
      )
    case '/about':
      return <About />
    case '/privacy':
      return <Privacy />
    case '/terms':
      return <Terms />
    case '/credits':
      return <Credits />
    default:
      return <Home />
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <Page />
      <ConsentNote />
    </ErrorScreen>
  </StrictMode>,
)
