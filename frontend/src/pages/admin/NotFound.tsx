import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/admin/kit";

/** A staff link that goes nowhere (old bookmark, typo). */
export default function AdminNotFound() {
  return (
    <EmptyState
      icon={Compass}
      title="This page doesn't exist"
      body="The link may be old, or the page has moved. Everything is in the menu on the left."
      action={
        <Button asChild>
          <Link to="/admin">Go to overview</Link>
        </Button>
      }
    />
  );
}
