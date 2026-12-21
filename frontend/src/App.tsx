import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'
import { ToastViewport } from './components/ui/ToastViewport'
import { AuthProvider } from './lib/auth'
import { queryClient } from './lib/queryClient'
import { ThemeProvider } from './lib/theme'
import { appRoutes } from './routes'

const router = createBrowserRouter(appRoutes)

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <RouterProvider router={router} />
          <ToastViewport />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App
