import { Missing } from "../../components/feedback/missing";

/** A previously listed vacancy may become inactive before the preview resolves. */
export default function NotFound() {
  return <Missing message="This vacancy is no longer available." />;
}
