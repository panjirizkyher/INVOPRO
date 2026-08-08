export interface User { id:number; email:string; full_name:string; role:number; perms:string[]; }
export interface Ticket {
  id:number;
  ticket_no:string;
  status_name:string;
  task_name:string;
  priority_name:string;
  description:string;
  pic_name:string|null;
  created_at:string;
  area_name?:string;
  warehouse_name?:string;
  sla_minutes?:number;
  processing_seconds?:number;
}
export interface DashStats { total:number; open:number; process:number; done:number; overdue:number; }
