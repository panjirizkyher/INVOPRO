import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth';
import ticketRoutes from './routes/tickets';
import dashboardRoutes from './routes/dashboard';
import userRoutes from './routes/users';
import { errorHandler } from './middleware/errorHandler';
import { initializeDatabase } from './db';

initializeDatabase();

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'WIPMS backend' });
});

app.use(errorHandler);

export default app;
