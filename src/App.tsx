import { createBrowserRouter, RouterProvider } from 'react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { HomePage } from '@/pages/home/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { OpenPage } from '@/pages/OpenPage'
import { ToolPage } from '@/pages/tool/ToolPage'

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'tools/:slug', element: <ToolPage /> },
      { path: 'open', element: <OpenPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
