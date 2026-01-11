import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { DashboardLayout } from '../components/Dashboard/DashboardLayout';
import { seedDatabase } from '../storage/seeder';
import '../shared/app.css'; // Global "Resolve" Design System

const Root: React.FC = () => {
  useEffect(() => {
    // 1. Initialize Database (Seeding defaults if empty)
    const initTerminal = async () => {
      try {
        await seedDatabase();
        console.log(">> TRADER.TERMINAL: System Online");
      } catch (error) {
        console.error(">> TRADER.TERMINAL: Initialization Failed", error);
      }
    };

    initTerminal();
  }, []);

  return (
    <DashboardLayout />
  );
};

// Mount the Terminal
const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>
  );
}