import { SignIn } from "../features/auth/sign-in";

/** Public entry point with no personal data dependencies. */
export default function Home() {
  return <SignIn />;
}
