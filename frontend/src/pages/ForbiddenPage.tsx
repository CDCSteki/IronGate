import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { Card } from '../components/Card';

export default function ForbiddenPage() {
  const { user } = useAuth();

  return (
    <Card className="mx-auto mt-8 max-w-md text-center">
      <h1 className="text-xl font-bold">You don't have access to this page</h1>
      <p className="mt-2 text-sm text-muted">
        Your account ({user?.role.toLowerCase()}) can't open it. Ask an admin if you need access.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
      >
        Back to home
      </Link>
    </Card>
  );
}