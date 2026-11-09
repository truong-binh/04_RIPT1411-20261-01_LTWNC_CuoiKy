import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Employees from './pages/Employees';
import EmployeeDetail from './pages/EmployeeDetail';
import EmployeeForm from './pages/EmployeeForm';
import Payroll from './pages/Payroll';
import PayrollRun from './pages/PayrollRun';
import AttendanceEdit from './pages/AttendanceEdit';
import Departments from './pages/Departments';
import Contractors from './pages/Contractors';
import Changes from './pages/Changes';
import Grades from './pages/Grades';
import Bonuses from './pages/Bonuses';
import AdminUsers from './pages/AdminUsers';
import Reports from './pages/Reports';
import Leave from './pages/Leave';
import Approvals from './pages/Approvals';
import Policy from './pages/Policy';

function Protected({ children }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function AdminOnly({ children }) {
  const { user } = useAuth();
  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <Protected>
                <Layout />
              </Protected>
            }
          >
            <Route path="/" element={<Dashboard />} />
            <Route path="/employees" element={<Employees />} />
            <Route path="/employees/new" element={<EmployeeForm />} />
            <Route path="/employees/:code" element={<EmployeeDetail />} />
            <Route path="/employees/:code/edit" element={<EmployeeForm />} />
            <Route path="/payroll" element={<Payroll />} />
            <Route path="/payroll/run" element={<PayrollRun />} />
            {/* Chấm công: 1 trang duy nhất (gộp Máy chấm công + Chấm công tháng + Tổng hợp công) */}
            <Route path="/attendance" element={<AttendanceEdit />} />
            <Route path="/attendance/edit" element={<Navigate to="/attendance" replace />} />
            <Route path="/departments" element={<Departments />} />
            <Route path="/contractors" element={<Contractors />} />
            <Route path="/changes" element={<Changes />} />
            <Route path="/grades" element={<Grades />} />
            <Route path="/bonuses" element={<Bonuses />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/leave" element={<Leave />} />
            <Route path="/approvals" element={<Approvals />} />
            <Route path="/device" element={<Navigate to="/attendance" replace />} />
            <Route path="/settings" element={<Policy />} />
            <Route path="/settings/payroll" element={<Navigate to="/settings" replace />} />
            <Route path="/settings/attendance" element={<Navigate to="/settings#cham-cong" replace />} />
            <Route
              path="/admin"
              element={
                <AdminOnly>
                  <AdminUsers />
                </AdminOnly>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
