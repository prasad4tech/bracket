import { useEffect, useState, useMemo } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';

const API_URL = import.meta.env.VITE_API_URL;

interface LeaderboardProps {
  bracketId: string;
  token: string;
}

interface LeaderboardEntry {
  email: string;
  name: string;
  totalPoints: number;
  correctResults: number;
  correctGoalDiffs: number;
  correctScoreLines: number;
  rank: number;
}

export default function Leaderboard({ bracketId, token }: LeaderboardProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);

  useEffect(() => {
    async function fetchLeaderboard() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_URL}/brackets/${bracketId}/leaderboard`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Failed to load leaderboard (${res.status})`);
        const data = await res.json();
        setEntries(data.leaderboard ?? []);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load leaderboard');
      } finally {
        setLoading(false);
      }
    }
    fetchLeaderboard();
  }, [bracketId, token]);

  const columns = useMemo<ColumnDef<LeaderboardEntry>[]>(
    () => [
      {
        accessorKey: 'rank',
        header: 'Rank',
        enableSorting: true,
        cell: (info) => info.getValue(),
      },
      {
        accessorKey: 'name',
        header: 'Name',
        enableSorting: false,
      },
      {
        accessorKey: 'totalPoints',
        header: 'Total Points',
        enableSorting: true,
        cell: (info) => info.getValue(),
      },
      {
        accessorKey: 'correctResults',
        header: 'Correct Results',
        enableSorting: false,
        cell: (info) => info.getValue(),
      },
      {
        accessorKey: 'correctGoalDiffs',
        header: 'Correct Goal Diffs',
        enableSorting: false,
        cell: (info) => info.getValue(),
      },
      {
        accessorKey: 'correctScoreLines',
        header: 'Correct Score Lines',
        enableSorting: false,
        cell: (info) => info.getValue(),
      },
    ],
    [],
  );

  const table = useReactTable({
    data: entries,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (loading) {
    return <p className="text-gray-500">Loading leaderboard…</p>;
  }

  if (error) {
    return <p className="text-red-600">{error}</p>;
  }

  if (entries.length === 0) {
    return <p className="text-gray-500">No leaderboard data yet. Results will appear after match scores are entered.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 shadow-sm">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gradient-to-r from-fifa-navy to-fifa-teal">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-white"
                  onClick={header.column.getCanSort() ? header.column.getToggleSortingHandler() : undefined}
                  style={{ cursor: header.column.getCanSort() ? 'pointer' : 'default' }}
                >
                  <span className="flex items-center gap-1">
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {header.column.getIsSorted() === 'asc' && ' ↑'}
                    {header.column.getIsSorted() === 'desc' && ' ↓'}
                  </span>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-gray-100">
          {table.getRowModel().rows.map((row, i) => {
            const rank = row.original.rank;
            const rankStyle = rank === 1 ? 'bg-fifa-gold/10 font-semibold' : rank <= 3 ? 'bg-fifa-sky/5' : '';
            return (
              <tr key={row.id} className={`${i % 2 === 0 ? 'bg-white' : 'bg-gray-50'} ${rankStyle} hover:bg-fifa-sky/10 transition`}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="whitespace-nowrap px-4 py-3 text-sm text-fifa-navy">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
