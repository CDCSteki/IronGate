import { useAuth } from '../auth/useAuth';
import { Card } from '../components/Card';

export default function HomePage() {
  const { user } = useAuth();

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