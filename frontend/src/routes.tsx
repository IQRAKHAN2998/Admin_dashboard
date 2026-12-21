import { Navigate, type RouteObject } from 'react-router-dom'
import { RequireAuth, RoleGate } from './components/auth/ProtectedRoute'
import { AppLayout } from './components/layout/AppLayout'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OverviewPage } from './pages/OverviewPage'
import { NewUserPage } from './pages/users/NewUserPage'
import { UserDetailPage } from './pages/users/UserDetailPage'
import { UsersPage } from './pages/users/UsersPage'
import { ProductDetailPage } from './pages/products/ProductDetailPage'
import { ProductsPage } from './pages/products/ProductsPage'
import { OrdersPage } from './pages/orders/OrdersPage'
import { OrderDetailPage } from './pages/orders/OrderDetailPage'
import { CreateOrderPage } from './pages/orders/CreateOrderPage'
import { AnalyticsPage } from './pages/analytics/AnalyticsPage'
import { NotificationsPage } from './pages/notifications/NotificationsPage'
import { AdminsPage } from './pages/admins/AdminsPage'
import { ProfilePage } from './pages/profile/ProfilePage'
import { SettingsPage } from './pages/settings/SettingsPage'

/** Every route in the app. Tests build routers from this same table. */
export const appRoutes: RouteObject[] = [
  { path: '/', element: <Navigate to="/dashboard" replace /> },
  { path: '/login', element: <LoginPage /> },
  {
    path: '/dashboard',
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            index: true,
            element: <OverviewPage />,
          },
          {
            path: 'users',
            element: <UsersPage />,
          },
          {
            path: 'users/new',
            element: (
              <RoleGate roles={['super_admin', 'admin']}>
                <NewUserPage />
              </RoleGate>
            ),
          },
          {
            path: 'users/:userId',
            element: <UserDetailPage />,
          },
          {
            path: 'products',
            element: <ProductsPage />,
          },
          {
            path: 'products/:productId',
            element: <ProductDetailPage />,
          },
          {
            path: 'orders',
            element: <OrdersPage />,
          },
          {
            path: 'orders/new',
            element: (
              <RoleGate roles={['super_admin', 'admin']}>
                <CreateOrderPage />
              </RoleGate>
            ),
          },
          {
            path: 'orders/:orderId',
            element: <OrderDetailPage />,
          },
          {
            path: 'analytics',
            element: <AnalyticsPage />,
          },
          {
            path: 'notifications',
            element: <NotificationsPage />,
          },
          {
            path: 'admins',
            element: (
              <RoleGate roles={['super_admin']}>
                <AdminsPage />
              </RoleGate>
            ),
          },
          {
            path: 'profile',
            element: <ProfilePage />,
          },
          {
            path: 'settings',
            element: (
              <RoleGate roles={['super_admin']}>
                <SettingsPage />
              </RoleGate>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]
