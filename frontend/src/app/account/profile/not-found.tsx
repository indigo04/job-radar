import { Missing } from "../../../components/feedback/missing";

/** Matching can be disabled on a collection-only installation. */
export default function NotFound() {
  return <Missing message="No matching profile configured." />;
}
