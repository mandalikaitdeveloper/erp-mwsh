import { queryOptions } from "@tanstack/react-query";
import * as policyService from "./policy.service";

export const transferPolicyKey = ["warehouse.transfer.policy"] as const;
export const transferPolicyQuery = () => queryOptions({ queryKey: transferPolicyKey, queryFn: policyService.getPolicy });
