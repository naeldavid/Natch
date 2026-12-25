import SwiftUI

struct DesignSystemTestView: View {
    var body: some View {
        VStack(spacing: 20) {
            // MARK: - Typography Test
            Text("Typography Test")
                .nLargeTitle()
                .padding()

            Text("Title 1")
                .nTitle1()
                .padding()

            Text("Title 2")
                .nTitle2()
                .padding()

            Text("Title 3")
                .nTitle3()
                .padding()

            Text("Headline")
                .nHeadline()
                .padding()

            Text("Body")
                .nBody()
                .padding()

            Text("Callout")
                .nCallout()
                .padding()

            Text("Subheadline")
                .nSubheadline()
                .padding()

            Text("Footnote")
                .nFootnote()
                .padding()

            Text("Caption 1")
                .nCaption1()
                .padding()

            Text("Caption 2")
                .nCaption2()
                .padding()

            // MARK: - Dynamic Type Test
            Text("Dynamic Type - Large Title")
                .dynamicType(size: .largeTitle)
                .padding()

            Text("Dynamic Type - Body")
                .dynamicType(size: .body)
                .padding()

            // MARK: - Button Test
            VStack(spacing: 10) {
                Button("Primary Button") {
                    print("Primary Button Tapped")
                }
                .primaryButton()

                Button("Secondary Button") {
                    print("Secondary Button Tapped")
                }
                .secondaryButton()

                Button("Tertiary Button") {
                    print("Tertiary Button Tapped")
                }
                .tertiaryButton()

                Button("Destructive Button") {
                    print("Destructive Button Tapped")
                }
                .destructiveButton()
            }
            .padding()
        }
        .padding()
        .background(Color.background)
    }
}

// Preview
struct DesignSystemTestView_Previews: PreviewProvider {
    static var previews: some View {
        DesignSystemTestView()
    }
}