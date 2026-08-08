import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, Layers, MapPin, Sparkles } from 'lucide-react';
import { api } from '../services/api';

const warehouses = [
  { id: 1, name: 'WH-BDG — Warehouse Bandung' },
  { id: 2, name: 'WH-JKT — Warehouse Jakarta' },
];

const departments = ['Receiving', 'Inventory', 'Quality', 'Engineering'];
const areas = ['A — Area A - Rack', 'B — Area B - Rack', 'C — Area C - Shelf'];
const taskTypes = [
  { id: 5, label: 'Tambah BIN', defaultUnit: 'BIN', requiresQuantity: true },
  { id: 6, label: 'Relokasi Barang', defaultUnit: 'LOCATION', requiresQuantity: true },
  { id: 7, label: 'Cycle Count', defaultUnit: 'LOCATION', requiresQuantity: true },
  { id: 8, label: 'Stock Opname', defaultUnit: 'LOCATION', requiresQuantity: true },
];
const priorities = [
  { id: 1, label: 'Low' },
  { id: 2, label: 'Medium' },
  { id: 3, label: 'High' },
  { id: 4, label: 'Critical' },
];

export default function CreateTicket() {
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState(departments[0]);
  const [area, setArea] = useState(areas[0]);
  const [warehouseId, setWarehouseId] = useState(warehouses[0].id);
  const [taskTypeId, setTaskTypeId] = useState(taskTypes[0].id);
  const [priorityId, setPriorityId] = useState(priorities[1].id);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState(taskTypes[0].defaultUnit);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const selectedTask = taskTypes.find((t) => t.id === taskTypeId);

  const createTicket = async () => {
    if (!description.trim()) return setError('Deskripsi ticket harus diisi.');
    setBusy(true);
    setError('');
    try {
      await api.post('/tickets', {
        description,
        task_type_id: taskTypeId,
        priority_id: priorityId,
        warehouse_id: warehouseId,
        department_id: 1,
        area_id: 1,
        quantity: quantity === '' ? null : Number(quantity),
        unit,
      });
      navigate('/tickets');
    } catch (e:any) {
      setError(e.response?.data?.msg || 'Gagal membuat ticket. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='page-panel'>
      <div className='page-title-group'>
        <div>
          <div className='eyebrow'><Sparkles size={16} style={{ verticalAlign: 'middle', marginRight: 8 }} /> Ticket Request</div>
          <h1>Buat Ticket</h1>
          <p className='page-subtitle'>Isi detail pekerjaan yang dibutuhkan untuk tim gudang Anda dan kirim langsung secara instan.</p>
        </div>
      </div>

      <div className='card form-card'>
        <div className='form-grid'>
          <div className='field-group'>
            <label>Departemen</label>
            <div className='input-with-icon'>
              <Archive size={16} />
              <select value={department} onChange={(e) => setDepartment(e.target.value)}>
                {departments.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
          </div>
          <div className='field-group'>
            <label>Area</label>
            <div className='input-with-icon'>
              <MapPin size={16} />
              <select value={area} onChange={(e) => setArea(e.target.value)}>
                {areas.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
          </div>
          <div className='field-group'>
            <label>Warehouse</label>
            <div className='input-with-icon'>
              <Layers size={16} />
              <select value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))}>
                {warehouses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
          </div>
          <div className='field-group'>
            <label>Jenis Task</label>
            <select value={taskTypeId} onChange={(e) => {
              const id = Number(e.target.value);
              setTaskTypeId(id);
              const t = taskTypes.find((x) => x.id === id);
              if (t) setUnit(t.defaultUnit);
            }}>
              {taskTypes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </div>
          <div className='field-group'>
            <label>Quantity{selectedTask?.requiresQuantity ? ' *' : ''}</label>
            <input
              type='number'
              min={0}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder={selectedTask?.requiresQuantity ? 'Wajib diisi' : 'Opsional'}
            />
          </div>
          <div className='field-group'>
            <label>Unit</label>
            <input type='text' value={unit} onChange={(e) => setUnit(e.target.value)} readOnly />
          </div>
          <div className='field-group'>
            <label>Prioritas</label>
            <select value={priorityId} onChange={(e) => setPriorityId(Number(e.target.value))}>
              {priorities.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </div>
          <div className='field-group'>
            <label>SLA</label>
            <div className='info-chip'>30m · KPI</div>
          </div>
          <div className='field-group full-width'>
            <label>Deskripsi</label>
            <textarea rows={6} value={description} onChange={(e) => setDescription(e.target.value)} placeholder='Tuliskan detail tugas atau kendala di lapangan.' />
          </div>
        </div>

        {error && <div className='form-error'>{error}</div>}
        <div className='form-actions'>
          <button className='button secondary' onClick={() => navigate('/tickets')} disabled={busy}>Batal</button>
          <button className='button primary' onClick={createTicket} disabled={busy}>Buat Ticket</button>
        </div>
      </div>
    </div>
  );
}
