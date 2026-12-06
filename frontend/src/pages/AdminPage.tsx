import { Card } from '../components/Card';

export default function AdminPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <Card>
        <p className="text-sm text-muted">User roles and settings will be managed here.</p>
      </Card>
    </div>
  );
}