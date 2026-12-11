import { NavLink } from 'react-router-dom';
import { FiCreditCard, FiGrid, FiRepeat, FiSettings, FiUsers } from 'react-icons/fi';
import type { IconType } from 'react-icons';
import logo from '../../assets/logo.svg';

interface NavItem {
  to: string;
  label: string;
  icon: IconType;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: FiGrid },
  { to: '/customers', label: 'Customers', icon: FiUsers },
  { to: '/accounts', label: 'Accounts', icon: FiCreditCard },
  { to: '/transactions', label: 'Transactions', icon: FiRepeat },
  { to: '/settings', label: 'Settings', icon: FiSettings },
];

interface SidebarProps {
  open: boolean;
  onNavigate: () => void;
}

export function Sidebar({ open, onNavigate }: SidebarProps) {
  return (
    <aside className={`app-sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
      <div className="sidebar-brand">
        <img src={logo} alt="" width={34} height={34} />
        <div>
          <div className="brand-name">NavyBank</div>
          <div className="brand-sub">Operations Console</div>
        </div>
      </div>
      <nav className="sidebar-nav">
        <div className="sidebar-section">Menu</div>
        {NAV_ITEMS.map(({ to, label, icon: Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
          >
            <Icon aria-hidden />
            <span className="flex-grow-1">{label}</span>
            {badge && <span className="sidebar-badge">{badge}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-footer small">Banking Microservices v1.0</div>
    </aside>
  );
}
