import { useEffect, useState } from 'react';

const utcDate = (date: Date) => date.toISOString().slice(0, 10);

export function useUtcToday() {
  const [today, setToday] = useState(() => utcDate(new Date()));

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;

    function scheduleMidnight() {
      const now = new Date();
      setToday(utcDate(now));
      const midnight = new Date(now);
      midnight.setUTCHours(24, 0, 0, 0);
      timeout = setTimeout(scheduleMidnight, midnight.getTime() - now.getTime());
    }

    scheduleMidnight();
    return () => clearTimeout(timeout);
  }, []);

  return today;
}
