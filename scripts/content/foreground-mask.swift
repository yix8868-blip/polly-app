import Foundation
import Vision
import CoreImage
import AppKit

let context = CIContext()
let args = CommandLine.arguments
for i in stride(from: 1, to: args.count, by: 2) {
    let input = URL(fileURLWithPath: args[i])
    let output = URL(fileURLWithPath: args[i + 1])
    let image = CIImage(contentsOf: input)!
    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(ciImage: image)
    do {
        try handler.perform([request])
        guard let result = request.results?.first, !result.allInstances.isEmpty else {
            print("No foreground: \(input.path)")
            continue
        }
        let mask = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
        let ciMask = CIImage(cvPixelBuffer: mask)
        let filtered = image.applyingFilter("CIBlendWithMask", parameters: [
            kCIInputBackgroundImageKey: CIImage(color: .clear).cropped(to: image.extent),
            kCIInputMaskImageKey: ciMask,
        ])
        try context.writePNGRepresentation(of: filtered, to: output, format: .RGBA8,
            colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
    } catch { print("\(input.path): \(error)") }
}
