import { Missing } from "../components/feedback/missing";

/** Recover from unknown routes. */
export default function NotFound() {
  return <Missing message="Page not found" />;
}
