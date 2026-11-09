const { query } = require('../lib/db');

// ----- Danh mục phòng ban (dùng cho tính lương / nhóm KPI) -----
async function ensureDepartments() {
  await query(`CREATE TABLE IF NOT EXISTS departments (
    id serial PRIMARY KEY,
    name text UNIQUE NOT NULL,
    kpi_group text NOT NULL DEFAULT 'BO',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz DEFAULT now()
  )`);
  await query(`ALTER TABLE departments ADD COLUMN IF NOT EXISTS attendance_input boolean NOT NULL DEFAULT false`);
  // tự nạp các phòng ban đang có trong hồ sơ NV mà chưa có trong danh mục
  await query(
    `INSERT INTO departments (name)
     SELECT DISTINCT department FROM employees
     WHERE department IS NOT NULL AND btrim(department) <> ''
       AND department NOT IN (SELECT name FROM departments)
     ON CONFLICT (name) DO NOTHING`);
}

async function listDepartments() {
  await ensureDepartments();
  await query(`ALTER TABLE departments ADD COLUMN IF NOT EXISTS attendance_input boolean NOT NULL DEFAULT false`);
  const { rows } = await query(
    `SELECT d.id, d.name, d.kpi_group, d.active, d.attendance_input,
            (SELECT count(*) FROM employees e WHERE e.department = d.name AND e.status='active') AS employee_count
     FROM departments d ORDER BY d.active DESC, d.name`);
  return rows.map((r) => ({ ...r, employee_count: Number(r.employee_count) }));
}

// Tên các phòng ban tính công theo INPUT (import Excel) thay vì máy chấm công.
async function inputDepartmentNames() {
  await query(`ALTER TABLE departments ADD COLUMN IF NOT EXISTS attendance_input boolean NOT NULL DEFAULT false`);
  const { rows } = await query(`SELECT name FROM departments WHERE attendance_input = true`);
  return rows.map((r) => r.name);
}

async function saveDepartment(id, body) {
  await ensureDepartments();
  const b = body || {};
  if (id) {
    // Đổi tên phòng ban -> cập nhật luôn hồ sơ NV đang mang tên cũ (giữ liên kết)
    if (b.name !== undefined) {
      const cur = (await query('SELECT name FROM departments WHERE id=$1', [id])).rows[0];
      const newName = String(b.name).trim();
      if (cur && newName && newName !== cur.name) {
        await query('UPDATE employees SET department=$1 WHERE department=$2', [newName, cur.name]);
      }
    }
    const sets = [], vals = [];
    if (b.name !== undefined) { vals.push(String(b.name).trim()); sets.push(`name=$${vals.length}`); }
    if (b.kpi_group !== undefined) { vals.push(b.kpi_group); sets.push(`kpi_group=$${vals.length}`); }
    if (b.active !== undefined) { vals.push(!!b.active); sets.push(`active=$${vals.length}`); }
    if (b.attendance_input !== undefined) { vals.push(!!b.attendance_input); sets.push(`attendance_input=$${vals.length}`); }
    if (!sets.length) return (await query('SELECT * FROM departments WHERE id=$1', [id])).rows[0];
    vals.push(id);
    const { rows } = await query(`UPDATE departments SET ${sets.join(', ')} WHERE id=$${vals.length} RETURNING *`, vals);
    return rows[0];
  }
  const name = String(b.name || '').trim();
  if (!name) { const e = new Error('Thiếu tên phòng ban'); e.status = 400; throw e; }
  const { rows } = await query(
    `INSERT INTO departments (name, kpi_group, active) VALUES ($1, $2, true)
     ON CONFLICT (name) DO UPDATE SET active=true RETURNING *`,
    [name, b.kpi_group || 'BO']);
  return rows[0];
}

module.exports = {
  ensureDepartments, listDepartments, saveDepartment, inputDepartmentNames,
};
