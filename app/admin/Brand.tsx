import styles from "./admin.module.css";

export default function Brand() {
  return (
    <a aria-label="Cart Check, về trang chủ" className={styles.brand} href="/">
      <svg aria-hidden viewBox="0 0 44 46" fill="currentColor" width="30" height="32">
        <path d="M13 16v-5a9 9 0 0 1 18 0v5" fill="none" stroke="currentColor" strokeWidth="3.6" />
        <path d="M4.5 15q.3-3.5 4-3.5H35q4 0 4.3 3.8l2.3 23q.4 5.2-5 5.2H7q-5 0-4.7-5Z" />
        <path d="m12 27 6.6 6.5L32 20" fill="none" stroke="var(--accent)" strokeLinejoin="round" strokeLinecap="round" strokeWidth="4" />
      </svg>
      Cart Check
    </a>
  );
}
