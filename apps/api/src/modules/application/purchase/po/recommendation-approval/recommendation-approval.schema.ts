// The wire schemas live in @erp/shared (the contract of recommendation approval, api.md → Approve body). The backend
// re-exports them and adds no internal schema.
export {
    RequestRecommendationApproveSchema,
    RequestRecommendationApprovePreviewSchema,
    ResponseRecommendationApproveSchema,
    ResponseRecommendationApprovePreviewSchema,
    type RequestRecommendationApproveDTO,
    type RequestRecommendationApprovePreviewDTO,
    type ResponseRecommendationApproveDTO,
    type ResponseRecommendationApprovePreviewDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
