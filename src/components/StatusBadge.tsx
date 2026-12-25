import React from 'react';
import { PosmStatus } from '../types/posm';
import { STATUS_STYLES } from '../utils/format';

interface StatusBadgeProps {
  status: PosmStatus;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, className = '' }) => {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES['Chờ duyệt'];
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold leading-none whitespace-nowrap ${style.bg} ${style.text} ${className}`}
    >
      {status}
    </span>
  );
};
