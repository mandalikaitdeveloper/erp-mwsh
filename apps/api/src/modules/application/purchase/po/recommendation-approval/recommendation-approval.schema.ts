// The wire schemas live in @erp/shared (the contract of recommendation approval, api.md → Approve body). The backend
// re-exports them and adds no internal schema.
export {
    RequestRecommendationApprovePreviewSchema,
    ResponseRecommendationApprovePreviewSchema,
    type RequestRecommendationApprovePreviewDTO,
    type ResponseRecommendationApprovePreviewDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
