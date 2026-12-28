import { useAuth } from '../auth/useAuth';
import { Card } from '../components/Card';
import HelpdeskDashboardPage from './HelpdeskDashboardPage';
import MemberDashboardPage from './MemberDashboardPage';

export default function HomePage() {
  const { user } = useAuth();

  if (user?.role === 'MEMBER') {
    return <MemberDashboardPage />;
  }

  if (user?.role === 'HELPDESK') {
    return <HelpdeskDashboardPage />;
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Welcome back</h1>
      <Card>
        <h2 className="font-semibold">Your account</h2>
        <p className="mt-2 text-sm text-muted">{user?.email}</p>
      </Card>
    </div>
  );
}
