import { createBrowserRouter, RouterProvider } from 'react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { HomePage } from '@/pages/home/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { OpenPage } from '@/pages/OpenPage'
import { ProjectsPage } from '@/pages/projects/ProjectsPage'
import { SettingsPage } from '@/pages/settings/SettingsPage'
import { ToolPage } from '@/pages/tool/ToolPage'

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'tools/:slug', element: <ToolPage /> },
      { path: 'open', element: <OpenPage /> },
      { path: 'projects', element: <ProjectsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
