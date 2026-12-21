import test from "node:test";
import assert from "node:assert/strict";
import { createInitialDetails, firstInvalidField, validateDetails } from "../../client/src/pages/booking/shared";

test("the first missing box from the top is the one shown to the customer", () => {
  const empty = createInitialDetails();
  assert.equal(firstInvalidField(validateDetails(empty)), "firstName");

  const mostlyDone = { ...empty, firstName: "Test", lastName: "Customer", phone: "4045550100", streetAddress: "1 Example St", zipCode: "30030" };
  assert.equal(firstInvalidField(validateDetails(mostlyDone)), "email");

  const done = { ...mostlyDone, email: "test@example.com", city: "Decatur" };
  assert.equal(firstInvalidField(validateDetails(done)), null);
});
