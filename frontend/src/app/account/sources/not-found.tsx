import { Missing } from "../../../components/feedback/missing";

/** A deployment without the monitoring route differs from an empty source registry. */
export default function NotFound() {
  return <Missing message="Source history is unavailable." />;
}
