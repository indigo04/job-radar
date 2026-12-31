import { Missing } from "../../components/feedback/missing";

/** A previously listed vacancy may be removed before the preview resolves. */
export default function NotFound() {
  return <Missing message="This vacancy is no longer available." />;
}
