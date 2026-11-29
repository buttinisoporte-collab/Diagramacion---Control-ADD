import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { SidebarProvider } from './context/SidebarContext';
import { AuthProvider, useAuth, RouteTracker } from './context/AuthContext';
import Sidebar from './components/Sidebar';
import Login from './pages/Login';
import ControlGarita from './pages/ControlGarita';
import Diagramacion from './pages/Diagramacion';
import MecanicaMatutina from './pages/MecanicaMatutina';
import ChecklistSalida from './pages/ChecklistSalida';
import DuranteViaje from './pages/DuranteViaje';
import DespuesViaje from './pages/DespuesViaje';
import ControlMecanico from './pages/ControlMecanico';
import MisControles from './pages/MisControles';
import Reportes from './pages/Reportes';
import Configuracion from './pages/Configuracion';
import Auxilios from './pages/Auxilios';
import ServiciosTuristicos from './pages/ServiciosTuristicos';
import SGCAuxilios from './pages/SGCAuxilios';
import Servicios from './pages/Servicios';
import ComunicadorTurnos from './pages/ComunicadorTurnos';
import PublicDiagramacion from './pages/PublicDiagramacion';
import ObjetosPerdidos from './pages/ObjetosPerdidos';
import RegistrarFirma from './pages/RegistrarFirma';
import MisVacaciones from './pages/MisVacaciones';
import AprobacionVacaciones from './pages/AprobacionVacaciones';
import GestionRRHHVacaciones from './pages/GestionRRHHVacaciones';
import ReportesVacaciones from './pages/ReportesVacaciones';
import GestionPersonal from './pages/GestionPersonal';
import DiagramacionLavadero from './pages/DiagramacionLavadero';
import ControlLimpieza from './pages/ControlLimpieza';
import { LavaderoAccessGuard } from './components/LavaderoAccessGuard';

function ProtectedRoute({ children, pantalla }: { children: React.ReactNode, pantalla: string }) {
  const { user, loading, hasAccess } = useAuth();
  
  if (loading) return <div className="flex-1 flex items-center justify-center">Cargando...</div>;
  if (!user) return <Navigate to="/login" replace />;
  
  let access = hasAccess(pantalla);
  if (pantalla === 'Reportes') {
      access = access || hasAccess('Reportes - Mecanica') || hasAccess('Reportes - Presentacion') || hasAccess('Reportes - Operaciones') || hasAccess('Reportes - Generales');
  }

  if (!access) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 text-slate-500">
        <h2 className="text-xl font-bold text-slate-800 mb-2">Acceso Denegado</h2>
        <p>No tienes permiso para ver esta pantalla.</p>
      </div>
    );
  }

  return <LavaderoAccessGuard pantalla={pantalla}>{children}</LavaderoAccessGuard>;
}

function MainLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <>{children}</>; // Only Login will be rendered if not user

  return (
    <SidebarProvider>
      <div className="flex h-full w-full bg-slate-50 font-sans text-slate-900 overflow-hidden">
        <Sidebar />
        <main className="flex-1 flex flex-col overflow-hidden min-w-0">
          <RouteTracker />
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}


function DefaultRouteRedirect() {
  const { user, loading, hasAccess } = useAuth();
  
  if (loading) return <div className="flex-1 flex items-center justify-center">Cargando...</div>;
  if (!user) return <Navigate to="/login" replace />;

  // Try custom configured landing page for the role first
  try {
    const landings = JSON.parse(localStorage.getItem('app_role_landing_pages') || '{}');
    const roleDefaultPath = landings[user.rol];
    if (roleDefaultPath) {
      let hasPageAccess = false;
      if (roleDefaultPath === '/garita' && hasAccess('Garita')) hasPageAccess = true;
      else if (roleDefaultPath === '/objetos-perdidos' && hasAccess('Objetos Perdidos')) hasPageAccess = true;
      else if (roleDefaultPath === '/registrar-firma' && hasAccess('Registrar Firma')) hasPageAccess = true;
      else if (roleDefaultPath === '/diagramacion' && hasAccess('Diagramacion')) hasPageAccess = true;
      else if (roleDefaultPath === '/servicios-turisticos' && hasAccess('Servicios Turísticos')) hasPageAccess = true;
      else if (roleDefaultPath === '/servicios' && hasAccess('Servicios')) hasPageAccess = true;
      else if (roleDefaultPath === '/mecanica-matutina' && hasAccess('Mecanica Matutina')) hasPageAccess = true;
      else if (roleDefaultPath === '/diagramacion-lavadero' && hasAccess('Diagramacion Lavadero')) hasPageAccess = true;
      else if (roleDefaultPath === '/control-limpieza' && hasAccess('Control Limpieza')) hasPageAccess = true;
      else if (roleDefaultPath === '/personal' && hasAccess('Gestion Personal')) hasPageAccess = true;
      else if (roleDefaultPath === '/control-mecanico' && hasAccess('Control Mecanico')) hasPageAccess = true;
      else if (roleDefaultPath === '/mis-controles' && hasAccess('Mis Controles')) hasPageAccess = true;
      else if (roleDefaultPath === '/auxilios' && hasAccess('Auxilios')) hasPageAccess = true;
      else if (roleDefaultPath === '/sgc-auxilios' && hasAccess('SGC Auxilios')) hasPageAccess = true;
      else if (roleDefaultPath === '/checklist-salida' && hasAccess('Checklist Salida')) hasPageAccess = true;
      else if (roleDefaultPath === '/durante-viaje' && hasAccess('Durante Viaje')) hasPageAccess = true;
     else if (roleDefaultPath === '/despues-viaje' && hasAccess('Despues de Viaje')) hasPageAccess = true;
      else if (roleDefaultPath === '/reportes' && (hasAccess('Reportes') || hasAccess('Reportes - Mecanica') || hasAccess('Reportes - Presentacion') || hasAccess('Reportes - Operaciones') || hasAccess('Reportes - Generales'))) hasPageAccess = true;
      else if (roleDefaultPath.startsWith('/configuracion') && hasAccess('Configuracion')) hasPageAccess = true;
      else if (roleDefaultPath === '/mis-vacaciones' && hasAccess('Mis Vacaciones')) hasPageAccess = true;
      else if (roleDefaultPath === '/aprobacion-vacaciones' && hasAccess('Aprobacion Vacaciones')) hasPageAccess = true;
      else if (roleDefaultPath === '/rrhh-vacaciones' && hasAccess('Gestion RRHH Vacaciones')) hasPageAccess = true;
      else if (roleDefaultPath === '/reportes-vacaciones' && hasAccess('Reportes Vacaciones')) hasPageAccess = true;

      if (hasPageAccess) {
        return <Navigate to={roleDefaultPath} replace />;
      }
    }
  } catch (e) {
    console.error('Error loading role default landing page:', e);
  }

  // Role-specific landing pages override fallback
  if (user.rol === 'Mecanico' && hasAccess('Control Mecanico')) return <Navigate to="/control-mecanico" replace />;
  if (user.rol === 'Conductor' && hasAccess('Checklist Salida')) return <Navigate to="/checklist-salida" replace />;

  if (hasAccess('Garita')) return <Navigate to="/garita" replace />;
  if (hasAccess('Diagramacion')) return <Navigate to="/diagramacion" replace />;
  if (hasAccess('Mecanica Matutina')) return <Navigate to="/mecanica-matutina" replace />;
  if (hasAccess('Control Mecanico')) return <Navigate to="/control-mecanico" replace />;
  if (hasAccess('Mis Controles')) return <Navigate to="/mis-controles" replace />;
  if (hasAccess('Checklist Salida')) return <Navigate to="/checklist-salida" replace />;
  if (hasAccess('Durante Viaje')) return <Navigate to="/durante-viaje" replace />;
 if (hasAccess('Despues de Viaje')) return <Navigate to="/despues-viaje" replace />;
  if (hasAccess('Aprobacion Vacaciones')) return <Navigate to="/aprobacion-vacaciones" replace />;
  if (hasAccess('Mis Vacaciones')) return <Navigate to="/mis-vacaciones" replace />;
  if (hasAccess('Gestion RRHH Vacaciones')) return <Navigate to="/rrhh-vacaciones" replace />;
  if (hasAccess('Reportes Vacaciones')) return <Navigate to="/reportes-vacaciones" replace />;
  if (hasAccess('Objetos Perdidos')) return <Navigate to="/objetos-perdidos" replace />;
  if (hasAccess('Registrar Firma')) return <Navigate to="/registrar-firma" replace />;
  if (hasAccess('Reportes') || hasAccess('Reportes - Mecanica') || hasAccess('Reportes - Presentacion') || hasAccess('Reportes - Operaciones') || hasAccess('Reportes - Generales')) return <Navigate to="/reportes" replace />;
  if (hasAccess('Configuracion')) return <Navigate to="/configuracion" replace />;
  
  return <div className="p-8 text-center font-bold text-slate-500">No tiene pantallas asignadas.</div>;
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <MainLayout>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/public/diagramacion" element={<PublicDiagramacion />} />
            
            <Route path="/" element={<DefaultRouteRedirect />} />
            <Route path="/garita" element={<ProtectedRoute pantalla="Garita"><ControlGarita /></ProtectedRoute>} />
            <Route path="/objetos-perdidos" element={<ProtectedRoute pantalla="Objetos Perdidos"><ObjetosPerdidos /></ProtectedRoute>} />
            <Route path="/registrar-firma" element={<ProtectedRoute pantalla="Registrar Firma"><RegistrarFirma /></ProtectedRoute>} />
            <Route path="/diagramacion" element={<ProtectedRoute pantalla="Diagramacion"><Diagramacion /></ProtectedRoute>} />
            <Route path="/mecanica-matutina" element={<ProtectedRoute pantalla="Mecanica Matutina"><MecanicaMatutina /></ProtectedRoute>} />
            <Route path="/diagramacion-lavadero" element={<ProtectedRoute pantalla="Diagramacion Lavadero"><DiagramacionLavadero /></ProtectedRoute>} />
            <Route path="/control-limpieza" element={<ProtectedRoute pantalla="Control Limpieza"><ControlLimpieza /></ProtectedRoute>} />
            <Route path="/checklist-salida" element={<ProtectedRoute pantalla="Checklist Salida"><ChecklistSalida /></ProtectedRoute>} />
            <Route path="/durante-viaje" element={<ProtectedRoute pantalla="Durante Viaje"><DuranteViaje /></ProtectedRoute>} />
            <Route path="/despues-viaje" element={<ProtectedRoute pantalla="Despues de Viaje"><DespuesViaje /></ProtectedRoute>} />
            <Route path="/control-mecanico" element={<ProtectedRoute pantalla="Control Mecanico"><ControlMecanico /></ProtectedRoute>} />
            <Route path="/mis-controles" element={<ProtectedRoute pantalla="Mis Controles"><MisControles /></ProtectedRoute>} />
            <Route path="/reportes" element={<ProtectedRoute pantalla="Reportes"><Reportes /></ProtectedRoute>} />
            <Route path="/configuracion" element={<ProtectedRoute pantalla="Configuracion"><Configuracion /></ProtectedRoute>} />
            <Route path="/auxilios" element={<ProtectedRoute pantalla="Auxilios"><Auxilios /></ProtectedRoute>} />
            <Route path="/sgc-auxilios" element={<ProtectedRoute pantalla="SGC Auxilios"><SGCAuxilios /></ProtectedRoute>} />
            <Route path="/servicios-turisticos" element={<ProtectedRoute pantalla="Servicios Turísticos"><ServiciosTuristicos /></ProtectedRoute>} />
            <Route path="/servicios" element={<ProtectedRoute pantalla="Servicios"><Servicios /></ProtectedRoute>} />
            <Route path="/comunicador" element={<ProtectedRoute pantalla="Comunicador"><ComunicadorTurnos /></ProtectedRoute>} />
            <Route path="/mis-vacaciones" element={<ProtectedRoute pantalla="Mis Vacaciones"><MisVacaciones /></ProtectedRoute>} />
            <Route path="/aprobacion-vacaciones" element={<ProtectedRoute pantalla="Aprobacion Vacaciones"><AprobacionVacaciones /></ProtectedRoute>} />
            <Route path="/rrhh-vacaciones" element={<ProtectedRoute pantalla="Gestion RRHH Vacaciones"><GestionRRHHVacaciones /></ProtectedRoute>} />
            <Route path="/reportes-vacaciones" element={<ProtectedRoute pantalla="Reportes Vacaciones"><ReportesVacaciones /></ProtectedRoute>} />
            <Route path="/personal" element={<ProtectedRoute pantalla="Gestion Personal"><GestionPersonal /></ProtectedRoute>} />
          </Routes>
        </MainLayout>
      </Router>
    </AuthProvider>
  );
}
