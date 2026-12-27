import ExpoModulesCore

// The padlock. expo-screen-orientation still locks the older way, which an iPad only
// obeys with UIRequiresFullScreen, and iOS 27 ignores that. This is Apple's replacement:
// the root view controller says it would like the screen to stay as it is, and the system
// agrees for as long as the app fills the screen.
// https://developer.apple.com/documentation/uikit/uiviewcontroller/prefersinterfaceorientationlocked

public class RotationLockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RotationLock")

    Constant("supported") {
      if #available(iOS 26.0, *) { return true }
      return false
    }

    AsyncFunction("set") { (on: Bool) in
      GameViewController.current?.locked = on
    }.runOnQueue(.main)
  }
}

public class RotationLockHandler: ExpoReactDelegateHandler {
  public override func createRootViewController() -> UIViewController? {
    let controller = GameViewController()
    GameViewController.current = controller
    return controller
  }
}

class GameViewController: ExpoRootViewController {
  static weak var current: GameViewController?

  var locked = false {
    didSet {
      if #available(iOS 26.0, *) { setNeedsUpdateOfPrefersInterfaceOrientationLocked() }
    }
  }

  @available(iOS 26.0, *)
  override var prefersInterfaceOrientationLocked: Bool { locked }

  // Full screen: the bar at the bottom fades away while nobody touches the screen.
  override var prefersHomeIndicatorAutoHidden: Bool { true }
}
