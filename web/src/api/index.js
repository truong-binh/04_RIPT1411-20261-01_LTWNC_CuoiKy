import client from './client';
import { saveBlob } from '../utils/exportExcel';

export const api = {
  login: (email, password) => client.post('/auth/login', { email, password }),
  authUsers: () => client.get('/auth/users'),
  createAuthUser: (data) => client.post('/auth/users', data),
  updateAuthUser: (id, data) => client.put(`/auth/users/${id}`, data),
  deleteAuthUser: (id) => client.delete(`/auth/users/${id}`),
  dashboard: (month, company) => client.get('/dashboard/stats', { params: { month, company } }),
  employees: (params) => client.get('/employees', { params }),
  employee: (code) => client.get(`/employees/${encodeURIComponent(code)}`),
  createEmployee: (data) => client.post('/employees', data),
  updateEmployee: (code, data) =>
    client.put(`/employees/${encodeURIComponent(code)}`, data),
  deleteEmployee: (code) =>
    client.delete(`/employees/${encodeURIComponent(code)}`),
  employeeMeta: () => client.get('/employees/meta'),
  suggestEmployeeCode: (params) => client.get('/employees/suggest-code', { params }),
  renameEmployee: (code, newCode) => client.put(`/employees/${encodeURIComponent(code)}/rename`, { new_code: newCode }),
  employeeImportFields: () => client.get('/employees/import/fields'),
  employeeImportCurrent: () => client.get('/employees/import/current'),
  employeeImportHistory: () => client.get('/employees/import/history'),
  checkEmployeeImport: (data) => client.post('/employees/import/check', data),
  commitEmployeeImport: (data) => client.post('/employees/import/commit', data),
  importLarkUid: (file) => {
    const form = new FormData();
    form.append('file', file);
    return client.post('/employees/import-lark-uid', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  employeeContracts: (code) => client.get(`/employees/${encodeURIComponent(code)}/contracts`),
  saveEmployeeContracts: (code, contracts) =>
    client.put(`/employees/${encodeURIComponent(code)}/contracts`, { contracts }),
  attendanceSettings: () => client.get('/settings/attendance'),
  saveAttendanceSettings: (data) => client.put('/settings/attendance', data),
  holidays: (year) => client.get('/settings/holidays', { params: { year } }),
  saveHolidays: (year, holidays) => client.put('/settings/holidays', { year, holidays }),
  salaries: (params) => client.get('/salaries', { params }),
  salaryMonths: () => client.get('/salaries/months'),
  attendance: (params) => client.get('/attendance', { params }),
  attendanceDetail: (code, month) =>
    client.get(`/attendance/${encodeURIComponent(code)}`, { params: { month } }),
  attendanceMatrix: (month) => client.get('/attendance/matrix', { params: { month } }),
  attendanceInit: (month) => client.post('/attendance/init', { month }),
  attendanceBulkSave: (month, records) =>
    client.put('/attendance/bulk', { month, records }),
  payrollPreview: (month, standard) =>
    client.get('/payroll/preview', { params: { month, standard } }),
  payrollCompute: (month, standard) =>
    client.post('/payroll/compute', { month, standard }),
  payrollInputs: (month) => client.get('/payroll/inputs', { params: { month } }),
  savePayrollInputs: (month, items) => client.put('/payroll/inputs', { month, items }),
  payrollPolicies: () => client.get('/payroll/policies'),
  createPayrollPolicy: (data) => client.post('/payroll/policies', data),
  payrollPeriod: (month) => client.get(`/payroll/periods/${month}`),
  payrollPeriodAction: (month, action, note) => client.post(`/payroll/periods/${month}/action`, { action, note }),
  payrollAdjustments: (month) => client.get('/payroll/adjustments', { params: { month } }),
  addPayrollAdjustment: (data) => client.post('/payroll/adjustments', data),
  deletePayrollAdjustment: (id) => client.delete(`/payroll/adjustments/${id}`),
  importKpi: (month, file) => {
    const form = new FormData();
    form.append('file', file);
    form.append('month', month);
    return client.post('/payroll/kpi-import', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  savePayrollPeriod: (month, data) => client.put(`/payroll/periods/${month}`, data),
  departments: () => client.get('/settings/departments'),
  companyLegal: () => client.get('/settings/company-legal'),
  saveCompanyLegal: (data) => client.put('/settings/company-legal', data),
  saveDepartment: (id, data) =>
    id ? client.put(`/settings/departments/${id}`, data) : client.post('/settings/departments', data),
  saveBaseline: (data) => client.post('/salaries/baseline', data),
  hrChanges: (params) => client.get('/hr/changes', { params }),
  hrArrears: (month) => client.get('/hr/arrears', { params: { month } }),
  hrEbitda: (month) => client.get('/hr/ebitda', { params: { month } }),
  hrGrades: () => client.get('/hr/grades'),
  hrKpiDetails: (params) => client.get('/hr/kpi-details', { params }),
  contractorSalaries: (month) =>
    client.get('/hr/contractor-salaries', { params: { month } }),
  // Quỹ phép
  leaveList: (year) => client.get('/hr/leave', { params: { year } }),
  leaveSave: (year, items) => client.put('/hr/leave', { year, items }),
  leaveImportBalance: (year, file) => {
    const form = new FormData();
    form.append('file', file);
    form.append('year', year);
    return client.post('/hr/leave/import', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  // Phê duyệt Lark
  approvals: (params) => client.get('/hr/approvals', { params }),
  // File đính kèm hồ sơ
  employeeFiles: (code) => client.get(`/employees/${encodeURIComponent(code)}/files`),
  uploadEmployeeFile: (code, file) => {
    const form = new FormData();
    form.append('file', file);
    return client.post(`/employees/${encodeURIComponent(code)}/files`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  downloadFile: async (id, fileName) => {
    const blob = await client.get(`/files/${id}/download`, { responseType: 'blob' });
    saveBlob(blob, fileName);
  },
  deleteFile: (id) => client.delete(`/files/${id}`),
  // Máy chấm công
  devicePing: () => client.get('/device/ping'),
  // đọc ~75 ngày log trực tiếp từ máy chấm công: mất ~25 giây
  deviceMatch: () => client.get('/device/match', { timeout: 90000 }),
  saveDeviceMatch: (pairs) => client.put('/device/match', { pairs }),
  deviceSync: (fromMonth) => client.post('/device/sync', { fromMonth }),
  deviceDaily: (params) => client.get('/device/daily', { params }),
  deviceEditDay: (data) => client.put('/device/daily', data),
  downloadTimesheetReport: async (month, deadline) => {
    const blob = await client.get('/device/timesheet-report', {
      params: { month, deadline }, responseType: 'blob',
    });
    saveBlob(blob, `up-lark-${month}.xlsx`);
  },
  importTimesheet: (month, file) => {
    const form = new FormData();
    form.append('file', file);
    form.append('month', month);
    return client.post('/device/import-timesheet', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  downloadPayrollReport: async (month) => {
    const blob = await client.get('/device/payroll-report', {
      params: { month }, responseType: 'blob',
    });
    saveBlob(blob, `bm-cham-cong-${month}.xlsx`);
  },
};
