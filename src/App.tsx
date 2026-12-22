import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { GalleryPage } from '@/pages/gallery/GalleryPage'
import { HomePage } from '@/pages/home/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { OpenPage } from '@/pages/OpenPage'
import { SettingsPage } from '@/pages/settings/SettingsPage'
import { ToolPage } from '@/pages/tool/ToolPage'

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'tools/:slug', element: <ToolPage /> },
      { path: 'open', element: <OpenPage /> },
      { path: 'gallery', element: <Navigate to="/gallery/photos" replace /> },
      { path: 'gallery/:kind', element: <GalleryPage /> },
      // The Projects page is gone: workflows are opened from Image Workflow itself.
      { path: 'projects', element: <Navigate to="/tools/image-workflow" replace /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
