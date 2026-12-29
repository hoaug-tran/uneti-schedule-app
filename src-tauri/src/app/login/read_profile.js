(() => {
  const LOGIN_PATH = "/dang-nhap";
  const PROFILE_KEYS = ["userData", "userSV", "studentData"];
  try {
    const stored = PROFILE_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
    if (stored) return JSON.parse(stored);
    const root = JSON.parse(localStorage.getItem("persist:root") || "null");
    const auth = JSON.parse(root?.auth || "null");
    const isSignedIn =
      auth?.isAuthenticated || !location.pathname.includes(LOGIN_PATH);
    return (isSignedIn && auth?.currentUser) || null;
  } catch {
    return null;
  }
})();
